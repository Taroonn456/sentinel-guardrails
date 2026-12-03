// GreenOps server logic: forecast cache, job planning and simulated execution.
// Every function takes the database client it should act as: the signed-in admin from a
// server function, or the service client from the verified scheduled callback.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { isDue, isFinished, planJob, type JobType, type Slot, type Urgency } from "./policy";

type Db = SupabaseClient<Database>;

const FORECAST_URL = "https://api.carbonintensity.org.uk/intensity";
/** The cache is refreshed when it is older than this. */
const REFRESH_AFTER_MS = 30 * 60_000;
const KEEP_FOR_MS = 7 * 24 * 3600_000;

export type ForecastSlot = { start: string; end: string; intensity: number; index: string | null };
export type Forecast = {
  slots: ForecastSlot[];
  /** When the shown data was fetched from the forecast service. */
  fetchedAt: string | null;
  /** True when the latest refresh failed and the last cached data is shown instead. */
  stale: boolean;
};

const apiSchema = z.object({
  data: z
    .array(
      z.object({
        from: z.string().max(40),
        to: z.string().max(40),
        intensity: z.object({ forecast: z.number().nullable(), index: z.string().max(20).nullable().optional() }),
      }),
    )
    .max(200),
});

async function fetchForecast(now: number): Promise<ForecastSlot[]> {
  // Start half an hour back so the slot that contains "now" is included.
  const from = `${new Date(now - 30 * 60_000).toISOString().slice(0, 16)}Z`;
  const res = await fetch(`${FORECAST_URL}/${from}/fw24h`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Forecast service answered ${res.status}`);
  const parsed = apiSchema.parse(await res.json());
  const slots = parsed.data.flatMap((row) => {
    const start = Date.parse(row.from);
    const end = Date.parse(row.to);
    if (Number.isNaN(start) || Number.isNaN(end) || end <= start || row.intensity.forecast === null) return [];
    return [
      {
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
        intensity: Math.max(0, Math.round(row.intensity.forecast)),
        index: row.intensity.index ?? null,
      },
    ];
  });
  if (slots.length === 0) throw new Error("Forecast service returned no usable data");
  return slots;
}

async function readCache(db: Db): Promise<{ slots: ForecastSlot[]; fetchedAt: string | null }> {
  const newest = await db.from("carbon_forecasts").select("fetched_at").order("fetched_at", { ascending: false }).limit(1);
  if (newest.error) throw new Error("Could not read the forecast cache.");
  const fetchedAt = newest.data[0]?.fetched_at ?? null;
  if (!fetchedAt) return { slots: [], fetchedAt: null };
  // The newest batch only: every row of one refresh shares its fetched_at.
  const rows = await db
    .from("carbon_forecasts")
    .select("slot_start, slot_end, intensity, intensity_index")
    .eq("fetched_at", fetchedAt)
    .order("slot_start", { ascending: true })
    .limit(200);
  if (rows.error) throw new Error("Could not read the forecast cache.");
  return {
    fetchedAt,
    slots: rows.data.map((r) => ({
      start: new Date(r.slot_start).toISOString(),
      end: new Date(r.slot_end).toISOString(),
      intensity: r.intensity,
      index: r.intensity_index,
    })),
  };
}

/** Returns the 24-hour forecast, refreshing the cache when it is old. Falls back to the cache, marked stale. */
export async function loadForecast(db: Db, now = Date.now()): Promise<Forecast> {
  const cache = await readCache(db);
  if (cache.fetchedAt && now - Date.parse(cache.fetchedAt) < REFRESH_AFTER_MS) {
    return { ...cache, stale: false };
  }
  try {
    const slots = await fetchForecast(now);
    const fetchedAt = new Date(now).toISOString();
    const { error } = await db.from("carbon_forecasts").upsert(
      slots.map((s) => ({
        slot_start: s.start,
        slot_end: s.end,
        intensity: s.intensity,
        intensity_index: s.index,
        fetched_at: fetchedAt,
      })),
      { onConflict: "slot_start" },
    );
    if (error) throw new Error("Could not store the forecast.");
    await db.from("carbon_forecasts").delete().lt("slot_end", new Date(now - KEEP_FOR_MS).toISOString());
    return { slots, fetchedAt, stale: false };
  } catch (error) {
    console.error("GreenOps forecast refresh failed:", error instanceof Error ? error.message : "unknown error");
    return { ...cache, stale: true };
  }
}

export function toPolicySlots(forecast: Forecast): Slot[] {
  return forecast.slots.map((s) => ({ start: Date.parse(s.start), end: Date.parse(s.end), intensity: s.intensity }));
}

export type NewJob = {
  name: string;
  type: JobType;
  urgency: Urgency;
  durationMinutes: number;
  energyKwh: number;
  /** ISO timestamp. */
  deadline: string;
};

/** Stores a job together with the scheduler's decision for it. */
export async function createJob(db: Db, userId: string, input: NewJob) {
  const now = Date.now();
  const forecast = await loadForecast(db, now);
  const plan = planJob(
    {
      type: input.type,
      urgency: input.urgency,
      durationMinutes: input.durationMinutes,
      energyKwh: input.energyKwh,
      deadline: Date.parse(input.deadline),
    },
    toPolicySlots(forecast),
    now,
  );

  const job = await db
    .from("jobs")
    .insert({
      name: input.name,
      job_type: input.type,
      urgency: input.urgency,
      duration_minutes: input.durationMinutes,
      energy_kwh: input.energyKwh,
      deadline: input.deadline,
      created_by: userId,
    })
    .select("id")
    .single();
  if (job.error) throw new Error("Could not save the job.");

  const run = await db.from("job_runs").insert({
    job_id: job.data.id,
    decision: plan.decision,
    reason: forecast.stale ? `${plan.reason} (Planned with the last cached forecast.)` : plan.reason,
    planned_start: new Date(plan.start).toISOString(),
    planned_end: new Date(plan.end).toISOString(),
    planned_intensity: plan.plannedIntensity,
    baseline_intensity: plan.baselineIntensity,
    planned_co2_g: plan.plannedCo2G,
    baseline_co2_g: plan.baselineCo2G,
    saved_co2_g: plan.savedCo2G,
  });
  if (run.error) {
    // A job without a schedule would never run; remove it rather than leave it behind.
    await db.from("jobs").delete().eq("id", job.data.id);
    throw new Error("Could not schedule the job.");
  }

  await advanceJobs(db, now);
  return { id: job.data.id, decision: plan.decision, reason: plan.reason, plannedStart: new Date(plan.start).toISOString() };
}

/** Starts queued jobs whose time has come and completes running jobs whose duration has passed. Execution is simulated. */
export async function advanceJobs(db: Db, now = Date.now()): Promise<{ started: number; finished: number }> {
  const open = await db
    .from("job_runs")
    .select("id, job_id, planned_start, started_at, jobs!inner(duration_minutes)")
    .is("finished_at", null)
    .order("planned_start", { ascending: true })
    .limit(500);
  if (open.error) throw new Error("Could not read the schedule.");

  const nowIso = new Date(now).toISOString();
  const toStart = open.data.filter((r) => r.started_at === null && isDue(Date.parse(r.planned_start), now));
  const toFinish = open.data.flatMap((r) => {
    if (r.started_at === null) return [];
    const startedAt = Date.parse(r.started_at);
    const minutes = r.jobs.duration_minutes;
    return isFinished(startedAt, minutes, now)
      ? [{ id: r.id, job_id: r.job_id, finishedAt: new Date(startedAt + minutes * 60_000).toISOString() }]
      : [];
  });

  if (toStart.length > 0) {
    const runs = await db.from("job_runs").update({ started_at: nowIso }).in("id", toStart.map((r) => r.id)).is("started_at", null);
    const jobs = await db.from("jobs").update({ status: "running" }).in("id", toStart.map((r) => r.job_id)).eq("status", "queued");
    if (runs.error || jobs.error) throw new Error("Could not start due jobs.");
  }
  if (toFinish.length > 0) {
    const results = await Promise.all(
      toFinish.map((r) => db.from("job_runs").update({ finished_at: r.finishedAt }).eq("id", r.id).is("finished_at", null)),
    );
    const jobs = await db.from("jobs").update({ status: "completed" }).in("id", toFinish.map((r) => r.job_id)).eq("status", "running");
    if (jobs.error || results.some((r) => r.error)) throw new Error("Could not complete finished jobs.");
  }
  return { started: toStart.length, finished: toFinish.length };
}

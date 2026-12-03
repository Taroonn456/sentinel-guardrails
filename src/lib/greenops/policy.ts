// Pure GreenOps scheduling rules: no I/O. Covered by src/test/greenops-policy.test.ts.

export const JOB_TYPES = ["hotfix", "nightly_build", "test_suite"] as const;
export type JobType = (typeof JOB_TYPES)[number];
export const URGENCIES = ["normal", "urgent"] as const;
export type Urgency = (typeof URGENCIES)[number];

export const JOB_TYPE_LABEL: Record<JobType, string> = {
  hotfix: "Hotfix",
  nightly_build: "Nightly build",
  test_suite: "Test suite",
};

/** One forecast slot. Times are epoch milliseconds, intensity is gCO2/kWh. */
export type Slot = { start: number; end: number; intensity: number };

export type Decision = "immediate_urgent" | "low_carbon_window" | "immediate_best" | "no_window_fits" | "no_forecast";

export type JobInput = {
  type: JobType;
  urgency: Urgency;
  durationMinutes: number;
  energyKwh: number;
  /** Epoch milliseconds. */
  deadline: number;
};

export type Plan = {
  decision: Decision;
  reason: string;
  start: number;
  end: number;
  plannedIntensity: number | null;
  baselineIntensity: number | null;
  plannedCo2G: number | null;
  baselineCo2G: number | null;
  savedCo2G: number | null;
};

const round2 = (v: number) => Math.round(v * 100) / 100;

/** CO2 grams = energy in kWh x average carbon intensity in gCO2/kWh. */
export function co2Grams(energyKwh: number, averageIntensity: number): number {
  return round2(energyKwh * averageIntensity);
}

/** Time-weighted average intensity over [start, end); null unless the forecast covers the whole span. */
export function averageIntensity(slots: readonly Slot[], start: number, end: number): number | null {
  if (end <= start) return null;
  let covered = 0;
  let weighted = 0;
  for (const slot of slots) {
    const overlap = Math.min(end, slot.end) - Math.max(start, slot.start);
    if (overlap > 0) {
      covered += overlap;
      weighted += overlap * slot.intensity;
    }
  }
  // Slots never overlap each other, so full coverage means covered equals the span.
  if (covered < end - start) return null;
  return weighted / covered;
}

function describeDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/**
 * Chooses when a job runs.
 * - Urgent jobs and hotfixes run immediately.
 * - Other jobs get the lowest-average-carbon window that fits their duration and finishes before the deadline.
 * - If no window fits, the job runs immediately and the reason says why.
 */
export function planJob(job: JobInput, slots: readonly Slot[], now: number): Plan {
  const span = job.durationMinutes * 60_000;
  const baselineIntensity = averageIntensity(slots, now, now + span);
  const baselineCo2G = baselineIntensity === null ? null : co2Grams(job.energyKwh, baselineIntensity);

  const immediate = (decision: Decision, reason: string): Plan => ({
    decision,
    reason,
    start: now,
    end: now + span,
    plannedIntensity: baselineIntensity === null ? null : round2(baselineIntensity),
    baselineIntensity: baselineIntensity === null ? null : round2(baselineIntensity),
    plannedCo2G: baselineCo2G,
    baselineCo2G,
    savedCo2G: baselineCo2G === null ? null : 0,
  });

  if (job.urgency === "urgent" || job.type === "hotfix") {
    const why = job.type === "hotfix" ? "Hotfixes" : "Urgent jobs";
    return immediate("immediate_urgent", `${why} run immediately, whatever the carbon intensity is.`);
  }

  if (now + span > job.deadline) {
    return immediate(
      "no_window_fits",
      `No window fits: the job takes ${describeDuration(job.durationMinutes)}, which cannot finish before the deadline. Running immediately.`,
    );
  }

  if (baselineIntensity === null) {
    return immediate("no_forecast", "No forecast data covers this job, so no low-carbon window could be chosen. Running immediately.");
  }

  // Candidate start times: right now, and the start of every later forecast slot.
  let bestStart = now;
  let bestIntensity = baselineIntensity;
  for (const slot of slots) {
    if (slot.start <= now || slot.start + span > job.deadline) continue;
    const avg = averageIntensity(slots, slot.start, slot.start + span);
    // Strictly lower only, so the earliest of equal windows wins.
    if (avg !== null && avg < bestIntensity) {
      bestStart = slot.start;
      bestIntensity = avg;
    }
  }

  if (bestStart === now) {
    return immediate(
      "immediate_best",
      `Right now is already the lowest-carbon window before the deadline (average ${Math.round(baselineIntensity)} gCO2/kWh). Running immediately.`,
    );
  }

  const plannedCo2G = co2Grams(job.energyKwh, bestIntensity);
  return {
    decision: "low_carbon_window",
    reason: `Lowest-carbon ${describeDuration(job.durationMinutes)} window that finishes before the deadline: average ${Math.round(bestIntensity)} gCO2/kWh, versus ${Math.round(baselineIntensity)} gCO2/kWh if run immediately.`,
    start: bestStart,
    end: bestStart + span,
    plannedIntensity: round2(bestIntensity),
    baselineIntensity: round2(baselineIntensity),
    plannedCo2G,
    baselineCo2G,
    savedCo2G: round2((baselineCo2G ?? plannedCo2G) - plannedCo2G),
  };
}

export type CarbonWindow = { start: number; end: number; averageIntensity: number };

/** Intensity at or below which a slot counts as low carbon: the lowest quarter of the forecast. */
export function lowCarbonThreshold(slots: readonly Slot[]): number | null {
  if (slots.length === 0) return null;
  const sorted = slots.map((s) => s.intensity).sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length / 4) - 1)] ?? null;
}

/** Runs of back-to-back slots in the lowest quarter of the forecast. */
export function lowCarbonWindows(slots: readonly Slot[]): CarbonWindow[] {
  const threshold = lowCarbonThreshold(slots);
  if (threshold === null) return [];
  const windows: (CarbonWindow & { count: number })[] = [];
  for (const slot of [...slots].sort((a, b) => a.start - b.start)) {
    if (slot.intensity > threshold) continue;
    const last = windows[windows.length - 1];
    if (last && last.end === slot.start) {
      last.averageIntensity = (last.averageIntensity * last.count + slot.intensity) / (last.count + 1);
      last.count += 1;
      last.end = slot.end;
    } else {
      windows.push({ start: slot.start, end: slot.end, averageIntensity: slot.intensity, count: 1 });
    }
  }
  return windows.map(({ start, end, averageIntensity: avg }) => ({ start, end, averageIntensity: round2(avg) }));
}

/** True when a queued job's chosen start time has arrived. */
export function isDue(plannedStart: number, now: number): boolean {
  return plannedStart <= now;
}

/** True when a running job has run for its whole estimated duration. */
export function isFinished(startedAt: number, durationMinutes: number, now: number): boolean {
  return startedAt + durationMinutes * 60_000 <= now;
}

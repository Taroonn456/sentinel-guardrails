// Read queries for GreenOps. Jobs are read in the browser as the signed-in admin; the forecast
// goes through the server, which refreshes its cache. Keys start with "greenops".
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { getForecast } from "@/lib/greenops.functions";

type JobRow = Database["public"]["Tables"]["jobs"]["Row"];
type RunRow = Database["public"]["Tables"]["job_runs"]["Row"];
export type JobWithRun = JobRow & { run: RunRow | null };

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export const jobsQuery = queryOptions({
  queryKey: ["greenops", "jobs"],
  queryFn: async (): Promise<JobWithRun[]> => {
    const res = await supabase.from("jobs").select("*, job_runs(*)").order("created_at", { ascending: false }).limit(300);
    if (res.error) throw new Error(res.error.message);
    return res.data.map(({ job_runs, ...job }) => ({ ...job, run: one<RunRow>(job_runs) }));
  },
});

export const forecastQuery = queryOptions({
  queryKey: ["greenops", "forecast"],
  queryFn: () => getForecast(),
  staleTime: 5 * 60_000,
});

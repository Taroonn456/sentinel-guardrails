import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, PageHeader, Panel, Pill, type Tone } from "@/components/guard/badges";
import { RouteError, RouteNotFound } from "@/components/guard/RouteFallbacks";
import { fmtDateTime, fmtDuration, fmtGrams, JobTypePill } from "@/components/greenops/shared";
import { Button } from "@/components/ui/button";
import { runSchedulerFn } from "@/lib/greenops.functions";
import { jobsQuery, type JobWithRun } from "@/lib/greenops/queries";

export const Route = createFileRoute("/_authenticated/schedule")({
  head: () => ({
    meta: [
      { title: "Schedule — Safeguard AIOps" },
      { name: "description", content: "Queued, running and completed pipeline jobs, with the reason for each chosen start time." },
      { property: "og:title", content: "Schedule — Safeguard AIOps" },
      { property: "og:description", content: "Queued, running and completed pipeline jobs, with the reason for each chosen start time." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(jobsQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: SchedulePage,
});

const DECISION: Record<string, { label: string; tone: Tone }> = {
  immediate_urgent: { label: "ran immediately · urgent", tone: "danger" },
  low_carbon_window: { label: "low-carbon window", tone: "success" },
  immediate_best: { label: "now is cleanest", tone: "success" },
  no_window_fits: { label: "no window fits", tone: "warning" },
  no_forecast: { label: "no forecast", tone: "warning" },
};

function JobCard({ job }: { job: JobWithRun }) {
  const run = job.run;
  const decision = run ? (DECISION[run.decision] ?? { label: run.decision, tone: "muted" as const }) : null;
  return (
    <li className="rounded-xl border border-border bg-background/40 p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <p className="truncate text-sm font-medium" title={job.name}>
          {job.name}
        </p>
        <JobTypePill type={job.job_type} urgent={job.urgency === "urgent"} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
        <div>
          <dt className="text-muted-foreground">{job.status === "queued" ? "Starts" : "Started"}</dt>
          <dd className="font-mono">{run ? fmtDateTime(run.started_at ?? run.planned_start) : "—"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{job.status === "completed" ? "Finished" : "Finishes"}</dt>
          <dd className="font-mono">
            {run ? fmtDateTime(run.finished_at ?? (run.started_at ? new Date(run.started_at).getTime() + job.duration_minutes * 60_000 : run.planned_end)) : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Deadline</dt>
          <dd className="font-mono">{fmtDateTime(job.deadline)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Size</dt>
          <dd className="font-mono">
            {fmtDuration(job.duration_minutes)} · {job.energy_kwh} kWh
          </dd>
        </div>
      </dl>
      {run ? (
        <div className="mt-3 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {decision ? <Pill tone={decision.tone}>{decision.label}</Pill> : null}
            {run.saved_co2_g !== null && run.saved_co2_g > 0 ? <Pill tone="success">saves {fmtGrams(run.saved_co2_g)} CO2 (est.)</Pill> : null}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">Why this time: </span>
            {run.reason}
          </p>
        </div>
      ) : null}
    </li>
  );
}

function SchedulePage() {
  // Jobs move on by themselves every few minutes; poll so the page follows along.
  const { data: jobs } = useSuspenseQuery({ ...jobsQuery, refetchInterval: 30_000 });
  const queryClient = useQueryClient();
  const runScheduler = useServerFn(runSchedulerFn);
  const check = useMutation({
    mutationFn: () => runScheduler(),
    onSuccess: (r) => {
      toast.success(r.started + r.finished === 0 ? "Nothing is due yet." : `${r.started} started, ${r.finished} completed.`);
      void queryClient.invalidateQueries({ queryKey: ["greenops", "jobs"] });
    },
    onError: () => toast.error("Could not check for due jobs."),
  });

  const start = (j: JobWithRun) => new Date(j.run?.started_at ?? j.run?.planned_start ?? j.created_at).getTime();
  const columns: { key: string; title: string; hint: string; empty: string; jobs: JobWithRun[] }[] = [
    {
      key: "queued",
      title: "Queued",
      hint: "Waiting for their chosen window",
      empty: "Nothing is waiting.",
      jobs: jobs.filter((j) => j.status === "queued").sort((a, b) => start(a) - start(b)),
    },
    {
      key: "running",
      title: "Running",
      hint: "Simulated execution in progress",
      empty: "Nothing is running.",
      jobs: jobs.filter((j) => j.status === "running").sort((a, b) => start(a) - start(b)),
    },
    {
      key: "completed",
      title: "Completed",
      hint: "Most recent first",
      empty: "Nothing has finished yet.",
      jobs: jobs.filter((j) => j.status === "completed").sort((a, b) => start(b) - start(a)).slice(0, 40),
    },
  ];

  return (
    <>
      <PageHeader
        title="Schedule"
        description="Every job with the time the scheduler chose and why. Due jobs are picked up automatically every 5 minutes; execution is simulated."
      >
        <Button variant="outline" onClick={() => check.mutate()} disabled={check.isPending}>
          <RefreshCw className={check.isPending ? "animate-spin" : ""} /> Check for due jobs now
        </Button>
      </PageHeader>

      {jobs.length === 0 ? (
        <EmptyState title="No jobs scheduled" hint="Create a pipeline job and it will appear here with its chosen start time.">
          <Button asChild size="sm" className="mt-2">
            <Link to="/pipeline-jobs">Create a job</Link>
          </Button>
        </EmptyState>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {columns.map((col) => (
            <Panel key={col.key} title={col.title} hint={col.hint} action={<Pill tone="muted">{col.jobs.length}</Pill>}>
              {col.jobs.length === 0 ? (
                <p className="text-sm text-muted-foreground">{col.empty}</p>
              ) : (
                <ul className="grid gap-2" aria-label={`${col.title} jobs`}>
                  {col.jobs.map((job) => (
                    <JobCard key={job.id} job={job} />
                  ))}
                </ul>
              )}
            </Panel>
          ))}
        </div>
      )}
    </>
  );
}

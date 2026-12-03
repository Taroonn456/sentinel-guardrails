import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState, PageHeader, Panel } from "@/components/guard/badges";
import { RouteError, RouteNotFound } from "@/components/guard/RouteFallbacks";
import { EstimateNote, fmtDateTime, fmtGrams, JobStatusPill } from "@/components/greenops/shared";
import { Button } from "@/components/ui/button";
import { jobsQuery } from "@/lib/greenops/queries";

export const Route = createFileRoute("/_authenticated/savings")({
  head: () => ({
    meta: [
      { title: "Savings — Safeguard AIOps" },
      { name: "description", content: "Estimated grams of CO2 saved per job and in total, compared with running every job immediately." },
      { property: "og:title", content: "Savings — Safeguard AIOps" },
      { property: "og:description", content: "Estimated grams of CO2 saved per job and in total, compared with running every job immediately." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(jobsQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: SavingsPage,
});

function SavingsPage() {
  const { data: jobs } = useSuspenseQuery({ ...jobsQuery, refetchInterval: 30_000 });

  const result = useMemo(() => {
    // Only jobs planned with forecast data have an estimate.
    const rows = jobs.flatMap((job) => {
      const run = job.run;
      if (!run || run.saved_co2_g === null || run.planned_co2_g === null || run.baseline_co2_g === null) return [];
      return [{ job, run, saved: run.saved_co2_g, planned: run.planned_co2_g, baseline: run.baseline_co2_g }];
    });
    const sum = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((total, r) => total + pick(r), 0);
    const baseline = sum((r) => r.baseline);
    const saved = sum((r) => r.saved);
    return {
      rows,
      withoutEstimate: jobs.length - rows.length,
      saved,
      baseline,
      planned: sum((r) => r.planned),
      savedCompleted: rows.filter((r) => r.job.status === "completed").reduce((t, r) => t + r.saved, 0),
      shifted: rows.filter((r) => r.saved > 0).length,
      percent: baseline > 0 ? (saved / baseline) * 100 : null,
    };
  }, [jobs]);

  if (jobs.length === 0) {
    return (
      <>
        <PageHeader title="Savings" description="CO2 saved by running jobs in low-carbon windows instead of immediately." />
        <EmptyState title="No savings to show yet" hint="Savings appear once jobs have been created and scheduled.">
          <Button asChild size="sm" className="mt-2">
            <Link to="/pipeline-jobs">Create a job</Link>
          </Button>
        </EmptyState>
      </>
    );
  }

  const chart = result.rows
    .slice(0, 12)
    .reverse()
    .map((r) => ({ name: r.job.name.length > 14 ? `${r.job.name.slice(0, 13)}…` : r.job.name, baseline: r.baseline, planned: r.planned }));
  const cards = [
    { label: "Total CO2 saved", value: fmtGrams(result.saved), hint: result.percent === null ? "Across all jobs" : `${result.percent.toFixed(1)}% less than running immediately`, tone: "text-success" },
    { label: "Saved by completed jobs", value: fmtGrams(result.savedCompleted), hint: "Jobs that have already finished", tone: "text-success" },
    { label: "If everything ran immediately", value: fmtGrams(result.baseline), hint: "The comparison baseline", tone: "text-foreground" },
    { label: "Jobs moved to a cleaner window", value: `${result.shifted} of ${result.rows.length}`, hint: "The rest ran immediately", tone: "text-foreground" },
  ];

  return (
    <>
      <PageHeader
        title="Savings"
        description="Grams of CO2 saved by each job's chosen start time, compared with running it the moment it was created. CO2 = energy in kWh × average carbon intensity."
      >
        <EstimateNote />
      </PageHeader>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="glass rounded-2xl p-4">
            <p className="text-sm font-medium">{c.label}</p>
            <p className={`mt-3 font-mono text-2xl tabular-nums ${c.tone}`}>{c.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{c.hint}</p>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Estimated, based on forecast data</p>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-4">
        {chart.length > 0 ? (
          <Panel title="Run immediately vs chosen time" hint="Grams of CO2 per job, latest 12 jobs · estimated, based on forecast data">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ left: -8, right: 6, top: 6 }}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip
                    cursor={{ fill: "var(--accent)" }}
                    contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }}
                    formatter={(value) => fmtGrams(Number(value))}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="baseline" name="Run immediately" fill="var(--danger)" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="planned" name="Chosen time" fill="var(--success)" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        ) : null}

        <Panel
          title="Per job"
          hint={
            result.withoutEstimate > 0
              ? `${result.withoutEstimate} job${result.withoutEstimate === 1 ? "" : "s"} planned without forecast data and left out`
              : "Every job, newest first"
          }
          action={<EstimateNote className="hidden sm:inline-flex" />}
        >
          {result.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No job has a forecast-based estimate yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-sm">
                <thead>
                  <tr className="text-left font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    <th className="pb-2 font-normal">Job</th>
                    <th className="pb-2 font-normal">Status</th>
                    <th className="pb-2 font-normal">Start</th>
                    <th className="pb-2 text-right font-normal">Run immediately</th>
                    <th className="pb-2 text-right font-normal">Chosen time</th>
                    <th className="pb-2 text-right font-normal">CO2 saved (est.)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {result.rows.map((r) => (
                    <tr key={r.job.id}>
                      <td className="max-w-[14rem] truncate py-2 pr-3 font-medium">{r.job.name}</td>
                      <td className="py-2 pr-3">
                        <JobStatusPill status={r.job.status} />
                      </td>
                      <td className="whitespace-nowrap py-2 pr-3 font-mono text-xs text-muted-foreground">{fmtDateTime(r.run.started_at ?? r.run.planned_start)}</td>
                      <td className="py-2 text-right font-mono tabular-nums">{fmtGrams(r.baseline)}</td>
                      <td className="py-2 text-right font-mono tabular-nums">{fmtGrams(r.planned)}</td>
                      <td className={`py-2 text-right font-mono tabular-nums ${r.saved > 0 ? "text-success" : "text-muted-foreground"}`}>{fmtGrams(r.saved)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-border font-medium">
                    <td className="pt-3" colSpan={3}>
                      Total
                    </td>
                    <td className="pt-3 text-right font-mono tabular-nums">{fmtGrams(result.baseline)}</td>
                    <td className="pt-3 text-right font-mono tabular-nums">{fmtGrams(result.planned)}</td>
                    <td className="pt-3 text-right font-mono tabular-nums text-success">{fmtGrams(result.saved)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}

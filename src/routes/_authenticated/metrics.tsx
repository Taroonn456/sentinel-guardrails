import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState, PageHeader, Panel } from "@/components/guard/badges";
import { RouteError, RouteNotFound } from "@/components/guard/RouteFallbacks";
import { Button } from "@/components/ui/button";
import { computeMetrics, type Metrics } from "@/lib/guard/policy";
import { metricsQuery } from "@/lib/guard/queries";

export const Route = createFileRoute("/_authenticated/metrics")({
  head: () => ({
    meta: [
      { title: "Metrics — Safeguard AIOps" },
      { name: "description", content: "Precision, recall, false positive rate and response time: rules only versus rules plus AI." },
      { property: "og:title", content: "Metrics — Safeguard AIOps" },
      { property: "og:description", content: "Precision, recall, false positive rate and response time: rules only versus rules plus AI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(metricsQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: MetricsPage,
});

const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);
const avg = (values: number[]) => (values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length);
const ms = (v: number | null) => (v === null ? "—" : v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`);

function truthOf(label: unknown): "attack" | "benign" | null {
  const row = Array.isArray(label) ? label[0] : label;
  if (row !== null && typeof row === "object" && "truth" in row) {
    return row.truth === "attack" ? "attack" : row.truth === "benign" ? "benign" : null;
  }
  return null;
}

function MetricsPage() {
  const { data } = useSuspenseQuery(metricsQuery);

  const result = useMemo(() => {
    const rows = data.flatMap((e) => {
      const truth = truthOf(e.event_labels);
      return truth ? [{ ...e, truth }] : [];
    });
    const rules = computeMetrics(rows.map((r) => ({ truth: r.truth, flagged: r.rules_flag })));
    const combined = computeMetrics(rows.map((r) => ({ truth: r.truth, flagged: r.final_flag })));
    const num = (list: (number | null)[]) => list.filter((v): v is number => v !== null);
    return {
      count: rows.length,
      attacks: rows.filter((r) => r.truth === "attack").length,
      rules,
      combined,
      rulesMs: avg(num(rows.map((r) => r.rules_ms))),
      combinedMs: avg(num(rows.map((r) => r.total_ms))),
    };
  }, [data]);

  if (result.count === 0) {
    return (
      <>
        <PageHeader title="Metrics" description="How accurate the detection is, measured against labelled simulator traffic." />
        <EmptyState title="No labelled results yet" hint="Metrics are calculated from simulator runs, where each request is known to be an attack or benign.">
          <Button asChild size="sm" className="mt-2">
            <Link to="/simulator">Run a simulation</Link>
          </Button>
        </EmptyState>
      </>
    );
  }

  const chart = [
    { name: "Precision", rules: (result.rules.precision ?? 0) * 100, combined: (result.combined.precision ?? 0) * 100 },
    { name: "Recall", rules: (result.rules.recall ?? 0) * 100, combined: (result.combined.recall ?? 0) * 100 },
    { name: "False positives", rules: (result.rules.falsePositiveRate ?? 0) * 100, combined: (result.combined.falsePositiveRate ?? 0) * 100 },
  ];
  const cards: { label: string; hint: string; rules: string; combined: string }[] = [
    { label: "Precision", hint: "Of everything flagged, how much was a real attack", rules: pct(result.rules.precision), combined: pct(result.combined.precision) },
    { label: "Recall", hint: "Of all real attacks, how many were caught", rules: pct(result.rules.recall), combined: pct(result.combined.recall) },
    { label: "False positive rate", hint: "Innocent requests wrongly flagged", rules: pct(result.rules.falsePositiveRate), combined: pct(result.combined.falsePositiveRate) },
    { label: "Average response time", hint: "From request arriving to decision", rules: ms(result.rulesMs), combined: ms(result.combinedMs) },
  ];

  return (
    <>
      <PageHeader
        title="Metrics"
        description={`Measured on the latest ${result.count} simulated requests (${result.attacks} attacks, ${result.count - result.attacks} benign). Labels come from the simulator and are compared only after the detector has decided.`}
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="glass rounded-2xl p-4">
            <p className="text-sm font-medium">{c.label}</p>
            <p className="text-xs text-muted-foreground">{c.hint}</p>
            <dl className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Rules only</dt>
                <dd className="font-mono text-2xl tabular-nums text-info">{c.rules}</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Rules + AI</dt>
                <dd className="font-mono text-2xl tabular-nums text-primary">{c.combined}</dd>
              </div>
            </dl>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel title="Rules only vs rules + AI" hint="Percent. Higher is better for precision and recall, lower for false positives.">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ left: -18, right: 6, top: 6 }}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis domain={[0, 100]} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} axisLine={false} />
                <Tooltip
                  cursor={{ fill: "var(--accent)" }}
                  contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }}
                  formatter={(value) => `${Number(value).toFixed(1)}%`}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="rules" name="Rules only" fill="var(--info)" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="combined" name="Rules + AI" fill="var(--primary)" radius={[6, 6, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Result counts" hint="How each request was judged against its label">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="pb-2 font-normal">Outcome</th>
                <th className="pb-2 text-right font-normal">Rules only</th>
                <th className="pb-2 text-right font-normal">Rules + AI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-mono tabular-nums">
              {(
                [
                  ["Attacks caught", "tp"],
                  ["Attacks missed", "fn"],
                  ["Benign flagged", "fp"],
                  ["Benign passed", "tn"],
                ] as const satisfies readonly (readonly [string, keyof Metrics])[]
              ).map(([label, key]) => (
                <tr key={key}>
                  <td className="py-2 font-sans">{label}</td>
                  <td className="py-2 text-right text-info">{result.rules[key]}</td>
                  <td className="py-2 text-right text-primary">{result.combined[key]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
    </>
  );
}

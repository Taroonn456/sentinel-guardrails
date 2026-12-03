import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { TriangleAlert } from "lucide-react";
import { EmptyState, PageHeader, Panel, Pill, timeAgo } from "@/components/guard/badges";
import { RouteError, RouteNotFound } from "@/components/guard/RouteFallbacks";
import { fmtDateTime, fmtTime } from "@/components/greenops/shared";
import { useNow } from "@/hooks/use-guard-live";
import { lowCarbonThreshold, lowCarbonWindows } from "@/lib/greenops/policy";
import { forecastQuery } from "@/lib/greenops/queries";

export const Route = createFileRoute("/_authenticated/carbon-forecast")({
  head: () => ({
    meta: [
      { title: "Carbon Forecast — Safeguard AIOps" },
      { name: "description", content: "The 24-hour carbon intensity forecast for Great Britain's grid, with low-carbon windows highlighted." },
      { property: "og:title", content: "Carbon Forecast — Safeguard AIOps" },
      { property: "og:description", content: "The 24-hour carbon intensity forecast for Great Britain's grid, with low-carbon windows highlighted." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(forecastQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: CarbonForecastPage,
});

function CarbonForecastPage() {
  const { data } = useSuspenseQuery({ ...forecastQuery, refetchInterval: 5 * 60_000 });
  const now = useNow(60_000);

  const view = useMemo(() => {
    const slots = data.slots.map((s) => ({ start: Date.parse(s.start), end: Date.parse(s.end), intensity: s.intensity }));
    const last = slots[slots.length - 1];
    // A closing point at the end of the last slot so its step is drawn.
    const points = slots.map((s) => ({ t: s.start, intensity: s.intensity }));
    if (last) points.push({ t: last.end, intensity: last.intensity });
    const values = slots.map((s) => s.intensity);
    return {
      slots,
      points,
      windows: lowCarbonWindows(slots),
      threshold: lowCarbonThreshold(slots),
      min: values.length ? Math.min(...values) : null,
      max: values.length ? Math.max(...values) : null,
      current: slots.find((s) => s.start <= now && now < s.end)?.intensity ?? null,
      first: slots[0]?.start ?? null,
      end: last?.end ?? null,
    };
  }, [data, now]);

  const status = data.stale ? (
    <Pill tone="warning">
      <TriangleAlert className="size-3" /> stale · last updated {data.fetchedAt ? timeAgo(data.fetchedAt, now) : "never"}
    </Pill>
  ) : (
    <Pill tone="success">live · updated {data.fetchedAt ? timeAgo(data.fetchedAt, now) : "just now"}</Pill>
  );

  return (
    <>
      <PageHeader
        title="Carbon Forecast"
        description="Forecast carbon intensity of Great Britain's electricity grid for the next 24 hours, from the UK Carbon Intensity service. Times are shown in your local time."
      >
        {status}
      </PageHeader>

      {data.stale ? (
        <div role="status" className="mb-4 flex items-start gap-3 rounded-2xl border border-warning/30 bg-warning/10 p-4 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
          <p>
            <span className="font-medium text-warning">Stale data.</span> The forecast service could not be reached, so this is the last saved forecast
            {data.fetchedAt ? ` from ${fmtDateTime(data.fetchedAt)}` : ""}. New jobs are planned with it until the service answers again.
          </p>
        </div>
      ) : null}

      {view.slots.length === 0 ? (
        <EmptyState title="No forecast available" hint="The forecast service could not be reached and nothing has been saved yet. Jobs created now will run immediately." />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Right now", value: view.current, tone: "text-foreground" },
              { label: "Cleanest half hour", value: view.min, tone: "text-success" },
              { label: "Dirtiest half hour", value: view.max, tone: "text-danger" },
              { label: "Low-carbon at or below", value: view.threshold, tone: "text-success" },
            ].map((c) => (
              <div key={c.label} className="glass rounded-2xl p-4">
                <p className="text-sm text-muted-foreground">{c.label}</p>
                <p className={`mt-2 font-mono text-2xl tabular-nums ${c.tone}`}>
                  {c.value === null ? "—" : c.value}
                  <span className="ml-1.5 text-xs text-muted-foreground">gCO2/kWh</span>
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <Panel title="Next 24 hours" hint="Green bands are low-carbon windows: the lowest quarter of the forecast">
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={view.points} margin={{ left: -14, right: 8, top: 8 }}>
                    <defs>
                      <linearGradient id="intensityFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="var(--border)" vertical={false} />
                    <XAxis
                      dataKey="t"
                      type="number"
                      scale="time"
                      domain={["dataMin", "dataMax"]}
                      tickFormatter={(t) => fmtTime(Number(t))}
                      tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={48}
                    />
                    <YAxis tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} axisLine={false} />
                    <Tooltip
                      contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }}
                      labelFormatter={(t) => fmtDateTime(Number(t))}
                      formatter={(value) => [`${Number(value)} gCO2/kWh`, "Forecast"]}
                    />
                    {view.windows.map((w) => (
                      <ReferenceArea key={w.start} x1={w.start} x2={w.end} fill="var(--success)" fillOpacity={0.16} stroke="var(--success)" strokeOpacity={0.35} />
                    ))}
                    {view.first !== null && view.end !== null && now > view.first && now < view.end ? (
                      <ReferenceLine x={now} stroke="var(--foreground)" strokeDasharray="3 3" label={{ value: "now", fill: "var(--muted-foreground)", fontSize: 10, position: "insideTopRight" }} />
                    ) : null}
                    <Area type="stepAfter" dataKey="intensity" stroke="var(--primary)" strokeWidth={2} fill="url(#intensityFill)" isAnimationActive={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Low-carbon windows" hint="Best times to run flexible jobs">
              {view.windows.length === 0 ? (
                <p className="text-sm text-muted-foreground">No low-carbon windows in this forecast.</p>
              ) : (
                <ul className="grid gap-2">
                  {view.windows.map((w) => (
                    <li key={w.start} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-success/25 bg-success/5 px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate font-mono text-sm">
                          {fmtDateTime(w.start)} – {fmtTime(w.end)}
                        </p>
                        <p className="text-xs text-muted-foreground">{Math.round((w.end - w.start) / 60_000)} minutes</p>
                      </div>
                      <Pill tone="success">{Math.round(w.averageIntensity)} gCO2/kWh</Pill>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </>
      )}
    </>
  );
}

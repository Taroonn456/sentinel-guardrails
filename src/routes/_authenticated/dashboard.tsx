import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, Ban, CheckSquare, KeyRound, MessageSquare, ShieldAlert } from "lucide-react";
import { Globe, type GlobeArc, type GlobeMarker } from "@/components/guard/Globe";
import { EmptyState, OutcomePill, PageHeader, Panel, Pill, RiskPill, timeAgo, ACTION_LABEL } from "@/components/guard/badges";
import { RouteError, RouteNotFound } from "@/components/guard/RouteFallbacks";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-guard-live";
import { TARGET_SITE } from "@/lib/guard/demo";
import { dashboardQuery } from "@/lib/guard/queries";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Live Dashboard — Safeguard AIOps" },
      { name: "description", content: "Real-time feed of events, attacks, blocked sources and risk levels." },
      { property: "og:title", content: "Live Dashboard — Safeguard AIOps" },
      { property: "og:description", content: "Real-time feed of events, attacks, blocked sources and risk levels." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(dashboardQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: Dashboard,
});

const tooltipStyle = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 12,
  fontSize: 12,
  color: "var(--foreground)",
};

function countdown(iso: string, now: number): string {
  const s = Math.max(0, Math.round((new Date(iso).getTime() - now) / 1000));
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m ${String(s % 60).padStart(2, "0")}s`;
}

function Dashboard() {
  const { data } = useSuspenseQuery(dashboardQuery);
  const now = useNow(1000);
  const minute = Math.floor(now / 60_000);

  const series = useMemo(() => {
    const buckets = Array.from({ length: 30 }, (_, i) => {
      const start = (minute - 29 + i) * 60_000;
      return { start, time: new Date(start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), attacks: 0, normal: 0 };
    });
    const first = buckets[0]?.start ?? 0;
    for (const e of data.recent) {
      const idx = Math.floor((new Date(e.created_at).getTime() - first) / 60_000);
      const b = buckets[idx];
      if (!b) continue;
      if (e.final_flag) b.attacks++;
      else b.normal++;
    }
    return buckets;
  }, [data.recent, minute]);

  const risk = useMemo(() => {
    const counts = { low: 0, medium: 0, high: 0 };
    for (const i of data.incidents) {
      if (i.risk_level === "low" || i.risk_level === "medium" || i.risk_level === "high") counts[i.risk_level]++;
    }
    return [
      { level: "Low", count: counts.low, fill: "var(--success)" },
      { level: "Medium", count: counts.medium, fill: "var(--warning)" },
      { level: "High", count: counts.high, fill: "var(--danger)" },
    ];
  }, [data.incidents]);

  const { arcs, markers } = useMemo(() => {
    const seen = new Set<string>();
    const a: GlobeArc[] = [];
    const m: GlobeMarker[] = [{ lat: TARGET_SITE.lat, lon: TARGET_SITE.lon, label: TARGET_SITE.label, tone: "primary" }];
    for (const e of data.feed) {
      if (e.lat === null || e.lon === null || seen.has(e.source)) continue;
      seen.add(e.source);
      const tone = e.final_flag ? "danger" : "success";
      a.push({ from: { lat: e.lat, lon: e.lon }, to: TARGET_SITE, tone });
      m.push({ lat: e.lat, lon: e.lon, tone, ...(e.final_flag && e.source_label ? { label: e.source_label } : {}) });
      if (a.length >= 14) break;
    }
    return { arcs: a, markers: m };
  }, [data.feed]);

  const hourAttacks = data.recent.filter((e) => e.final_flag).length;
  const blocks = data.blocks.filter((b) => new Date(b.expires_at).getTime() > now);
  const stats = [
    { label: "Events, last hour", value: data.recent.length, icon: Activity, tone: "text-info" },
    { label: "Flagged as attack", value: hourAttacks, icon: ShieldAlert, tone: "text-danger" },
    { label: "Active blocks", value: blocks.length, icon: Ban, tone: "text-warning" },
    { label: "Waiting for approval", value: data.pendingApprovals, icon: CheckSquare, tone: "text-primary" },
  ];

  return (
    <>
      <PageHeader title="Live Dashboard" description="What the agent is seeing and doing right now. Updates as events arrive.">
        <Pill tone="success">
          <span className="relative flex size-2">
            <span className="animate-pulse-ring absolute inset-0 rounded-full bg-success" />
            <span className="relative size-2 rounded-full bg-success" />
          </span>
          Live
        </Pill>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="glass rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-xs text-muted-foreground">{s.label}</p>
              <s.icon className={`size-4 shrink-0 ${s.tone}`} />
            </div>
            <p className="mt-2 font-mono text-3xl font-medium tabular-nums">{s.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="grid gap-4">
          <Panel title="Attacks over time" hint="Events per minute, last 30 minutes">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series} margin={{ left: -18, right: 6, top: 6 }}>
                  <defs>
                    <linearGradient id="attackFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--danger)" stopOpacity={0.5} />
                      <stop offset="100%" stopColor="var(--danger)" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="normalFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--success)" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="var(--success)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="time" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={40} />
                  <YAxis allowDecimals={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="normal" name="Normal" stroke="var(--success)" fill="url(#normalFill)" strokeWidth={2} isAnimationActive={false} />
                  <Area type="monotone" dataKey="attacks" name="Attacks" stroke="var(--danger)" fill="url(#attackFill)" strokeWidth={2} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel title="Event feed" hint="Newest first">
            {data.feed.length === 0 ? (
              <EmptyState title="No events yet" hint="Send some traffic from the Attack Simulator or try the Demo Target.">
                <Button asChild size="sm" className="mt-2">
                  <Link to="/simulator">Open the simulator</Link>
                </Button>
              </EmptyState>
            ) : (
              <ul className="max-h-[30rem] divide-y divide-border overflow-y-auto" aria-label="Event feed">
                {data.feed.map((e) => (
                  <li key={e.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                    <span className={`inline-flex size-8 items-center justify-center rounded-lg bg-secondary ${e.final_flag ? "text-danger" : "text-muted-foreground"}`}>
                      {e.kind === "login" ? <KeyRound className="size-4" /> : <MessageSquare className="size-4" />}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm">{e.kind === "login" ? `Login as ${e.account ?? "unknown"}` : (e.content ?? "Chat message")}</p>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {e.source_label ? `${e.source_label} · ` : ""}
                        {e.source} · {timeAgo(e.created_at, now)}
                        {e.simulated ? " · simulated" : ""}
                      </p>
                    </div>
                    <OutcomePill outcome={e.outcome} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="grid content-start gap-4">
          <Panel title="Traffic into the demo app" hint="Red arcs are sources flagged as attacks">
            <Globe arcs={arcs} markers={markers} className="mx-auto max-w-sm" />
          </Panel>

          <Panel title="Risk levels" hint="Incidents in the last 24 hours">
            <div className="h-40">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={risk} margin={{ left: -24, right: 6, top: 6 }}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="level" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--accent)" }} />
                  <Bar dataKey="count" name="Incidents" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                    {risk.map((r) => (
                      <Cell key={r.level} fill={r.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel title="Blocked sources" hint="Each block lifts itself when the timer runs out">
            {blocks.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing is blocked right now.</p>
            ) : (
              <ul className="grid gap-2" aria-label="Blocked sources">
                {blocks.map((b) => (
                  <li key={b.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border p-3">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-sm">{b.target}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {ACTION_LABEL[b.kind] ?? b.kind} on {b.target_type}
                        {b.incidents?.source_label ? ` · ${b.incidents.source_label}` : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      {b.incidents ? <RiskPill level={b.incidents.risk_level} /> : null}
                      <p className="mt-1 font-mono text-[11px] text-muted-foreground">lifts in {countdown(b.expires_at, now)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

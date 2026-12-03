import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ChevronDown, KeyRound, MessageSquare, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { ACTION_LABEL, EmptyState, OutcomePill, PageHeader, Pill, RiskPill, StatusPill, timeAgo } from "@/components/guard/badges";
import { RouteError, RouteNotFound } from "@/components/guard/RouteFallbacks";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-guard-live";
import { undoActionFn } from "@/lib/guard.functions";
import { isBlockActive } from "@/lib/guard/policy";
import { auditQuery, incidentsQuery } from "@/lib/guard/queries";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/incidents")({
  head: () => ({
    meta: [
      { title: "Incidents — Safeguard AIOps" },
      { name: "description", content: "Timeline of detected attacks with evidence, the agent's reasoning and actions." },
      { property: "og:title", content: "Incidents — Safeguard AIOps" },
      { property: "og:description", content: "Timeline of detected attacks with evidence, the agent's reasoning and actions." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(incidentsQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: Incidents,
});

type Incident = Awaited<ReturnType<NonNullable<typeof incidentsQuery.queryFn>>>[number];

const TYPE_LABEL: Record<string, string> = { brute_force: "Brute force login", prompt_injection: "Prompt injection" };

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function Incidents() {
  const { data } = useSuspenseQuery(incidentsQuery);
  const [open, setOpen] = useState<string | null>(data[0]?.id ?? null);
  const now = useNow(5000);

  return (
    <>
      <PageHeader title="Incidents" description="Each detected attack, newest first: the evidence, why the agent scored it the way it did, and what it did about it." />
      {data.length === 0 ? (
        <EmptyState title="No incidents yet" hint="Run a brute force burst or prompt injection samples to see the agent respond.">
          <Button asChild size="sm" className="mt-2">
            <Link to="/simulator">Open the simulator</Link>
          </Button>
        </EmptyState>
      ) : (
        <ol className="relative grid gap-3 border-l border-border pl-5 sm:pl-7" aria-label="Incident timeline">
          {data.map((incident) => (
            <li key={incident.id} className="relative">
              <span
                className={cn(
                  "absolute -left-[1.6rem] top-5 size-3 rounded-full ring-4 ring-background sm:-left-[2.1rem]",
                  incident.risk_level === "high" ? "bg-danger" : incident.risk_level === "medium" ? "bg-warning" : "bg-success",
                )}
                aria-hidden
              />
              <article className="glass rounded-2xl">
                <button
                  type="button"
                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 text-left"
                  aria-expanded={open === incident.id}
                  onClick={() => setOpen(open === incident.id ? null : incident.id)}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold">{TYPE_LABEL[incident.type] ?? incident.type}</h2>
                      <RiskPill level={incident.risk_level} score={incident.risk_score} />
                      <StatusPill status={incident.status} />
                    </div>
                    <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
                      {incident.source_label ? `${incident.source_label} · ` : ""}
                      {incident.source} · {timeAgo(incident.created_at, now)} · found by {incident.detected_by}
                    </p>
                  </div>
                  <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open === incident.id && "rotate-180")} />
                </button>
                {open === incident.id ? <IncidentDetail incident={incident} now={now} /> : null}
              </article>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

function IncidentDetail({ incident, now }: { incident: Incident; now: number }) {
  const undo = useServerFn(undoActionFn);
  const queryClient = useQueryClient();
  const audit = useQuery(auditQuery(incident.id));
  const mutation = useMutation({
    mutationFn: (actionId: string) => undo({ data: { actionId } }),
    onSuccess: () => {
      toast.success("Action undone. The restriction is lifted.");
      void queryClient.invalidateQueries({ queryKey: ["guard"] });
    },
    onError: () => toast.error("Could not undo that action."),
  });
  const evidence = asRecord(incident.evidence);
  const ai = asRecord(evidence["ai"]);
  const rules = Array.isArray(evidence["matched_rules"]) ? evidence["matched_rules"].map(asRecord) : [];
  const factors = Array.isArray(evidence["factors"]) ? evidence["factors"].filter((f): f is string => typeof f === "string") : [];
  const excerpt = typeof evidence["prompt_excerpt"] === "string" ? evidence["prompt_excerpt"] : null;

  return (
    <div className="grid gap-5 border-t border-border p-4 lg:grid-cols-2">
      <section>
        <h3 className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Agent's reasoning</h3>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{incident.reasoning}</p>
        {incident.response_ms !== null ? (
          <p className="mt-2 font-mono text-xs text-muted-foreground">Responded in {incident.response_ms} ms</p>
        ) : null}

        <h3 className="mt-5 font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Action taken</h3>
        <ul className="mt-2 grid gap-2">
          {incident.actions.map((a) => {
            const live = a.blocks.find((b) => isBlockActive(b, new Date(now)));
            return (
              <li key={a.id} className="rounded-xl border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{ACTION_LABEL[a.action] ?? a.action}</span>
                    <StatusPill status={a.status} />
                    <Pill tone="muted">{a.automatic ? "automatic" : "admin approved"}</Pill>
                  </div>
                  {a.status === "executed" && live ? (
                    <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate(a.id)}>
                      <Undo2 /> Undo
                    </Button>
                  ) : null}
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">{a.reason}</p>
                {a.blocks.map((b) => (
                  <p key={b.id} className="mt-1 font-mono text-[11px] text-muted-foreground">
                    {b.target_type} {b.target} ·{" "}
                    {b.revoked_at
                      ? "lifted by admin"
                      : isBlockActive(b, new Date(now))
                        ? `expires ${new Date(b.expires_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                        : "expired"}
                  </p>
                ))}
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h3 className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Evidence</h3>
        {excerpt ? (
          <blockquote className="mt-2 rounded-xl border border-border bg-background/60 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-warning">Untrusted text, shown as data</p>
            <p className="mt-1 whitespace-pre-wrap break-words font-mono text-xs">{excerpt}</p>
          </blockquote>
        ) : null}
        {factors.length > 0 ? (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {factors.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        ) : null}
        {rules.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {rules.map((r) => (
              <Pill key={String(r["id"])} tone={r["severity"] === "strong" ? "danger" : "warning"}>
                rule: {String(r["label"])}
              </Pill>
            ))}
          </div>
        ) : null}
        {typeof ai["label"] === "string" ? (
          <p className="mt-3 rounded-xl border border-border p-3 text-sm">
            <span className="font-mono text-xs text-primary">
              AI: {ai["label"]} · {Math.round(Number(ai["confidence"]) * 100)}% confident
            </span>
            <br />
            <span className="text-muted-foreground">{String(ai["reason"] ?? "")}</span>
          </p>
        ) : null}

        {incident.events.length > 0 ? (
          <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
            {incident.events.map((e) => (
              <li key={e.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2">
                {e.kind === "login" ? <KeyRound className="size-3.5 text-muted-foreground" /> : <MessageSquare className="size-3.5 text-muted-foreground" />}
                <span className="truncate font-mono text-xs">
                  {new Date(e.created_at).toLocaleTimeString()} · {e.kind === "login" ? e.account : e.content}
                </span>
                <OutcomePill outcome={e.outcome} />
              </li>
            ))}
          </ul>
        ) : null}

        <h3 className="mt-5 font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Audit trail</h3>
        <ul className="mt-2 grid gap-1 font-mono text-[11px] text-muted-foreground">
          {(audit.data ?? []).map((row) => (
            <li key={row.id} className="truncate">
              {new Date(row.created_at).toLocaleTimeString()} · {row.actor.startsWith("admin:") ? "admin" : row.actor} · {row.event.replace(/_/g, " ")}
              {typeof asRecord(row.details)["action"] === "string" ? ` · ${String(asRecord(row.details)["action"])}` : ""}
            </li>
          ))}
          {audit.isPending ? <li>Loading…</li> : null}
        </ul>
      </section>
    </div>
  );
}

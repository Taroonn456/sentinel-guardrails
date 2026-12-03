import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { ACTION_LABEL, EmptyState, PageHeader, Panel, Pill, RiskPill, timeAgo } from "@/components/guard/badges";
import { RouteError, RouteNotFound } from "@/components/guard/RouteFallbacks";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-guard-live";
import { decideApprovalFn } from "@/lib/guard.functions";
import { approvalsQuery } from "@/lib/guard/queries";

export const Route = createFileRoute("/_authenticated/approvals")({
  head: () => ({
    meta: [
      { title: "Approvals — Safeguard AIOps" },
      { name: "description", content: "Approve or reject the high-risk actions the agent has proposed." },
      { property: "og:title", content: "Approvals — Safeguard AIOps" },
      { property: "og:description", content: "Approve or reject the high-risk actions the agent has proposed." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(approvalsQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: Approvals,
});

const TYPE_LABEL: Record<string, string> = { brute_force: "Brute force login", prompt_injection: "Prompt injection" };

function Approvals() {
  const { data } = useSuspenseQuery(approvalsQuery);
  const decide = useServerFn(decideApprovalFn);
  const queryClient = useQueryClient();
  const now = useNow(5000);
  const mutation = useMutation({
    mutationFn: (input: { approvalId: string; decision: "approved" | "rejected" }) => decide({ data: input }),
    onSuccess: (_r, input) => {
      toast.success(input.decision === "approved" ? "Approved. The action is now in force." : "Rejected. Nothing was applied.");
      void queryClient.invalidateQueries({ queryKey: ["guard"] });
    },
    onError: () => toast.error("Could not save that decision."),
  });
  const pending = data.filter((a) => a.status === "pending");
  const decided = data.filter((a) => a.status !== "pending");

  return (
    <>
      <PageHeader title="Approvals" description="High-risk actions wait here. Nothing in this list takes effect until you approve it." />
      {pending.length === 0 ? (
        <EmptyState title="Nothing is waiting" hint="When the agent scores an incident as high risk, its proposed action appears here for your decision." />
      ) : (
        <ul className="grid gap-3" aria-label="Pending approvals">
          {pending.map((a) => (
            <li key={a.id} className="glass rounded-2xl p-4 sm:p-5">
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold">{ACTION_LABEL[a.actions?.action ?? ""] ?? "Action"}</h2>
                    {a.incidents ? <RiskPill level={a.incidents.risk_level} score={a.incidents.risk_score} /> : null}
                    <Pill tone="warning">waiting {timeAgo(a.created_at, now).replace(" ago", "")}</Pill>
                  </div>
                  <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
                    {TYPE_LABEL[a.incidents?.type ?? ""] ?? "Incident"} · {a.incidents?.source_label ? `${a.incidents.source_label} · ` : ""}
                    {a.incidents?.source}
                    {a.incidents?.account ? ` · ${a.incidents.account}` : ""}
                  </p>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{a.incidents?.reasoning}</p>
                </div>
                <div className="flex gap-2 sm:flex-col">
                  <Button disabled={mutation.isPending} onClick={() => mutation.mutate({ approvalId: a.id, decision: "approved" })}>
                    <Check /> Approve
                  </Button>
                  <Button variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate({ approvalId: a.id, decision: "rejected" })}>
                    <X /> Reject
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {decided.length > 0 ? (
        <Panel className="mt-6" title="Earlier decisions">
          <ul className="divide-y divide-border">
            {decided.map((a) => (
              <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm">
                    {ACTION_LABEL[a.actions?.action ?? ""] ?? "Action"} · {a.incidents?.source}
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground">{a.decided_at ? timeAgo(a.decided_at, now) : ""}</p>
                </div>
                <Pill tone={a.status === "approved" ? "success" : "muted"}>{a.status}</Pill>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </>
  );
}

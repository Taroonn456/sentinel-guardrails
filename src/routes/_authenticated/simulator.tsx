import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { Bug, KeyRound, Square, Users, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, OutcomePill, PageHeader, Panel, Pill } from "@/components/guard/badges";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { planSimulation, runSimulationStep } from "@/lib/guard.functions";

export const Route = createFileRoute("/_authenticated/simulator")({
  head: () => ({
    meta: [
      { title: "Attack Simulator — Safeguard AIOps" },
      { name: "description", content: "Send normal traffic, a brute force burst or prompt injection samples at the demo app." },
      { property: "og:title", content: "Attack Simulator — Safeguard AIOps" },
      { property: "og:description", content: "Send normal traffic, a brute force burst or prompt injection samples at the demo app." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Simulator,
});

type Scenario = "normal" | "brute_force" | "injection";
const SCENARIOS: { id: Scenario; label: string; detail: string; icon: LucideIcon; tone: string }[] = [
  { id: "normal", label: "Normal traffic", detail: "12 everyday logins and questions from customers across India.", icon: Users, tone: "text-success" },
  { id: "brute_force", label: "Brute force burst", detail: "A rapid run of wrong passwords. Each run picks one of three attack shapes.", icon: KeyRound, tone: "text-danger" },
  { id: "injection", label: "Prompt injection samples", detail: "8 manipulation attempts, obvious and disguised, mixed with 4 innocent questions.", icon: Bug, tone: "text-warning" },
];

interface Row {
  id: number;
  kind: string;
  truth: string;
  from: string;
  detail: string;
  status: string;
  riskScore: number | null;
}

const STATUS_TO_OUTCOME: Record<string, string> = { ok: "allowed" };

function Simulator() {
  const plan = useServerFn(planSimulation);
  const step = useServerFn(runSimulationStep);
  const queryClient = useQueryClient();
  const [running, setRunning] = useState<Scenario | null>(null);
  const [title, setTitle] = useState("");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [rows, setRows] = useState<Row[]>([]);
  const stop = useRef(false);
  const nextId = useRef(1);

  async function run(scenario: Scenario) {
    if (running) return;
    stop.current = false;
    setRunning(scenario);
    setRows([]);
    setTitle("");
    setProgress({ done: 0, total: 0 });
    try {
      const planned = await plan({ data: { scenario } });
      setTitle(planned.title);
      setProgress({ done: 0, total: planned.keys.length });
      let done = 0;
      // One request at a time, in order, the way a real burst arrives.
      for (const key of planned.keys) {
        if (stop.current) break;
        const r = await step({ data: { key } });
        done++;
        setProgress({ done, total: planned.keys.length });
        setRows((prev) => [{ id: nextId.current++, ...r }, ...prev]);
      }
      toast.success(stop.current ? "Simulation stopped." : "Simulation finished.");
    } catch {
      toast.error("The simulation stopped because a request failed. Try again.");
    } finally {
      setRunning(null);
      void queryClient.invalidateQueries({ queryKey: ["guard"] });
    }
  }

  return (
    <>
      <PageHeader
        title="Attack Simulator"
        description="Sends labelled test traffic at the built-in demo app only. There is no way to aim it at any other address."
      />
      <div className="grid gap-3 md:grid-cols-3">
        {SCENARIOS.map((s) => (
          <div key={s.id} className="glass flex flex-col rounded-2xl p-5">
            <span className={`inline-flex size-10 items-center justify-center rounded-xl bg-secondary ${s.tone}`}>
              <s.icon className="size-5" />
            </span>
            <h2 className="mt-4 font-semibold">{s.label}</h2>
            <p className="mt-1 flex-1 text-sm text-muted-foreground">{s.detail}</p>
            <Button className="mt-4" variant={s.id === "normal" ? "secondary" : "default"} disabled={running !== null} onClick={() => run(s.id)}>
              {running === s.id ? "Running…" : `Run ${s.label.toLowerCase()}`}
            </Button>
          </div>
        ))}
      </div>

      <Panel
        className="mt-4"
        title={title || "Run log"}
        hint="The attack or benign label is stored for the Metrics page. The detector never sees it."
        action={
          running ? (
            <Button size="sm" variant="outline" onClick={() => (stop.current = true)}>
              <Square /> Stop
            </Button>
          ) : rows.length > 0 ? (
            <Button asChild size="sm" variant="outline">
              <Link to="/incidents">See incidents</Link>
            </Button>
          ) : null
        }
      >
        {progress.total > 0 ? (
          <div className="mb-4">
            <Progress value={(progress.done / progress.total) * 100} aria-label="Simulation progress" />
            <p className="mt-1.5 font-mono text-xs text-muted-foreground">
              {progress.done} of {progress.total} requests sent
            </p>
          </div>
        ) : null}
        {rows.length === 0 ? (
          <EmptyState title="Nothing sent yet" hint="Pick a scenario above. Results appear here one request at a time." />
        ) : (
          <ul className="divide-y divide-border" aria-label="Simulation results">
            {rows.map((r) => (
              <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm">{r.kind === "login" ? `Login as ${r.detail}` : r.detail}</p>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">{r.from}</p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <Pill tone={r.truth === "attack" ? "danger" : "success"}>label: {r.truth}</Pill>
                  <OutcomePill outcome={STATUS_TO_OUTCOME[r.status] ?? r.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

import { Bot, FileText, Gauge, ListChecks, Radio, ShieldCheck, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface Node {
  icon: LucideIcon;
  title: string;
  detail: string;
  tone: string;
}

const NODES: Node[] = [
  { icon: Radio, title: "Event in", detail: "Login or chat message", tone: "text-info" },
  { icon: ListChecks, title: "Pattern rules", detail: "Thresholds and known tricks", tone: "text-warning" },
  { icon: Bot, title: "AI classifier", detail: "Label, confidence, reason", tone: "text-primary" },
  { icon: Gauge, title: "Risk score", detail: "0 to 100", tone: "text-danger" },
  { icon: ShieldCheck, title: "Action", detail: "Auto, or wait for approval", tone: "text-success" },
  { icon: FileText, title: "Audit log", detail: "Every decision recorded", tone: "text-muted-foreground" },
];

/** The agent's pipeline as connected nodes with input and output ports. */
export function WorkflowCard({ className }: { className?: string }) {
  return (
    <div className={cn("glass rounded-2xl p-5 sm:p-6", className)}>
      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">Agent workflow</p>
          <h3 className="mt-1 truncate text-lg font-semibold">How every request is handled</h3>
        </div>
        <span className="inline-flex shrink-0 items-center gap-2 rounded-full border border-success/30 bg-success/10 px-3 py-1 font-mono text-[11px] text-success">
          <span className="relative flex size-2">
            <span className="animate-pulse-ring absolute inset-0 rounded-full bg-success" />
            <span className="relative size-2 rounded-full bg-success" />
          </span>
          Running
        </span>
      </div>
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {NODES.map((node, i) => (
          <li
            key={node.title}
            className="group relative rounded-xl border border-border bg-background/50 p-4 transition-colors hover:border-primary/40"
          >
            <span className="absolute -left-1.5 top-1/2 size-3 -translate-y-1/2 rounded-full border border-border bg-card" aria-hidden />
            <span className="absolute -right-1.5 top-1/2 size-3 -translate-y-1/2 rounded-full border border-primary/60 bg-primary/30" aria-hidden />
            <div className="flex items-start gap-3">
              <span className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary", node.tone)}>
                <node.icon className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="font-mono text-[10px] text-muted-foreground">STEP {String(i + 1).padStart(2, "0")}</p>
                <p className="truncate font-medium">{node.title}</p>
                <p className="text-sm text-muted-foreground">{node.detail}</p>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

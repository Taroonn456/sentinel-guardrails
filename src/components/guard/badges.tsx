import { cn } from "@/lib/utils";

const TONES = {
  success: "border-success/30 bg-success/10 text-success",
  warning: "border-warning/30 bg-warning/10 text-warning",
  danger: "border-danger/35 bg-danger/10 text-danger",
  info: "border-info/30 bg-info/10 text-info",
  muted: "border-border bg-secondary text-muted-foreground",
} as const;
export type Tone = keyof typeof TONES;

export function Pill({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function riskTone(level: string): Tone {
  return level === "high" ? "danger" : level === "medium" ? "warning" : "success";
}

export function RiskPill({ level, score }: { level: string; score?: number }) {
  return (
    <Pill tone={riskTone(level)}>
      {level} risk{score === undefined ? "" : ` · ${score}`}
    </Pill>
  );
}

const OUTCOME: Record<string, { label: string; tone: Tone }> = {
  allowed: { label: "allowed", tone: "success" },
  failed: { label: "failed login", tone: "muted" },
  blocked: { label: "blocked", tone: "danger" },
  rate_limited: { label: "rate limited", tone: "warning" },
  prompt_blocked: { label: "prompt blocked", tone: "danger" },
};
export function OutcomePill({ outcome }: { outcome: string }) {
  const o = OUTCOME[outcome] ?? { label: outcome, tone: "muted" as const };
  return <Pill tone={o.tone}>{o.label}</Pill>;
}

const STATUS: Record<string, { label: string; tone: Tone }> = {
  mitigated: { label: "mitigated", tone: "success" },
  logged: { label: "logged only", tone: "muted" },
  pending_approval: { label: "needs approval", tone: "warning" },
  rejected: { label: "rejected", tone: "muted" },
  undone: { label: "undone", tone: "info" },
  executed: { label: "executed", tone: "success" },
};
export function StatusPill({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, tone: "muted" as const };
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

export const ACTION_LABEL: Record<string, string> = {
  log: "Log only",
  rate_limit: "Rate limit",
  temporary_block: "Temporary block",
  block_prompt: "Block prompt",
  lock_session: "Lock session",
};

export function PageHeader({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
      </div>
      {children ? <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div> : null}
    </header>
  );
}

export function Panel({ title, hint, children, className, action }: { title?: string; hint?: string; children: React.ReactNode; className?: string; action?: React.ReactNode }) {
  return (
    <section className={cn("glass rounded-2xl p-4 sm:p-5", className)}>
      {title ? (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">{title}</h2>
            {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
          </div>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function EmptyState({ title, hint, children }: { title: string; hint: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{hint}</p>
      {children}
    </div>
  );
}

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

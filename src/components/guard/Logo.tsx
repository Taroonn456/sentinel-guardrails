import { cn } from "@/lib/utils";

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <svg viewBox="0 0 64 64" className="size-8 shrink-0" aria-hidden="true">
        <rect width="64" height="64" rx="14" className="fill-secondary" />
        <path
          d="M32 10 50 17v14c0 11.5-7.4 19.6-18 23-10.6-3.4-18-11.5-18-23V17l18-7Z"
          fill="none"
          className="stroke-primary"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="31" r="5" className="fill-primary" />
      </svg>
      {compact ? null : (
        <span className="leading-tight">
          <span className="block text-sm font-semibold tracking-tight">Safeguard</span>
          <span className="block font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">AIOps agent</span>
        </span>
      )}
    </span>
  );
}

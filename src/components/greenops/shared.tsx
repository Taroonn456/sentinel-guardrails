import { Leaf } from "lucide-react";
import { Pill, type Tone } from "@/components/guard/badges";
import { JOB_TYPE_LABEL, type JobType } from "@/lib/greenops/policy";

const dateTime = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const timeOnly = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

export const fmtDateTime = (iso: string | number) => dateTime.format(new Date(iso));
export const fmtTime = (iso: string | number) => timeOnly.format(new Date(iso));

export function fmtGrams(grams: number | null): string {
  if (grams === null) return "—";
  const abs = Math.abs(grams);
  if (abs >= 1000) return `${(grams / 1000).toFixed(2)} kg`;
  return `${abs >= 100 ? Math.round(grams) : Math.round(grams * 10) / 10} g`;
}

export function fmtDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const m = minutes % 60;
  return m === 0 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 60)} h ${m} min`;
}

const STATUS: Record<string, { label: string; tone: Tone }> = {
  queued: { label: "queued", tone: "info" },
  running: { label: "running", tone: "warning" },
  completed: { label: "completed", tone: "success" },
};
export function JobStatusPill({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, tone: "muted" as const };
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

export function JobTypePill({ type, urgent }: { type: JobType; urgent: boolean }) {
  return (
    <Pill tone={urgent || type === "hotfix" ? "danger" : "muted"}>
      {JOB_TYPE_LABEL[type]}
      {urgent ? " · urgent" : ""}
    </Pill>
  );
}

/** Required wording wherever savings are shown. */
export function EstimateNote({ className }: { className?: string }) {
  return (
    <Pill tone="success" {...(className ? { className } : {})}>
      <Leaf className="size-3" /> estimated, based on forecast data
    </Pill>
  );
}

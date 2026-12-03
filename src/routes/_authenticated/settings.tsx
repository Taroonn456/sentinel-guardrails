import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Panel, Pill } from "@/components/guard/badges";
import { RouteError, RouteNotFound } from "@/components/guard/RouteFallbacks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { saveSettings } from "@/lib/guard.functions";
import { settingsQuery } from "@/lib/guard/queries";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Safeguard AIOps" },
      { name: "description", content: "Detection thresholds, block duration and the agent on/off switch." },
      { property: "og:title", content: "Settings — Safeguard AIOps" },
      { property: "og:description", content: "Detection thresholds, block duration and the agent on/off switch." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(settingsQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: SettingsPage,
});

type NumberKey =
  | "bf_threshold"
  | "bf_window_seconds"
  | "block_minutes"
  | "rate_limit_per_minute"
  | "ai_confidence_pct"
  | "medium_risk_threshold"
  | "high_risk_threshold";

const FIELDS: { key: NumberKey; label: string; hint: string; min: number; max: number; group: "bf" | "ai" | "risk" }[] = [
  { key: "bf_threshold", label: "Failed logins allowed", hint: "More than this many inside the window counts as brute force.", min: 1, max: 100, group: "bf" },
  { key: "bf_window_seconds", label: "Window (seconds)", hint: "How far back failed logins are counted.", min: 10, max: 3600, group: "bf" },
  { key: "block_minutes", label: "Block duration (minutes)", hint: "Every block lifts itself after this long. Approved high-risk blocks last four times longer.", min: 1, max: 1440, group: "bf" },
  { key: "rate_limit_per_minute", label: "Rate limit (logins per minute)", hint: "What a rate-limited source is still allowed.", min: 1, max: 60, group: "bf" },
  { key: "ai_confidence_pct", label: "AI confidence needed (%)", hint: "The classifier must be at least this sure before its verdict counts.", min: 10, max: 100, group: "ai" },
  { key: "medium_risk_threshold", label: "Medium risk starts at", hint: "Scores below this are low risk.", min: 1, max: 99, group: "risk" },
  { key: "high_risk_threshold", label: "High risk starts at", hint: "Scores from here up wait for your approval.", min: 2, max: 100, group: "risk" },
];

function SettingsPage() {
  const { data } = useSuspenseQuery(settingsQuery);
  const save = useServerFn(saveSettings);
  const queryClient = useQueryClient();
  const [agentEnabled, setAgentEnabled] = useState(data.agent_enabled);
  const [aiEnabled, setAiEnabled] = useState(data.ai_enabled);
  const [values, setValues] = useState<Record<NumberKey, string>>({
    bf_threshold: String(data.bf_threshold),
    bf_window_seconds: String(data.bf_window_seconds),
    block_minutes: String(data.block_minutes),
    rate_limit_per_minute: String(data.rate_limit_per_minute),
    ai_confidence_pct: String(Math.round(Number(data.ai_confidence_threshold) * 100)),
    medium_risk_threshold: String(data.medium_risk_threshold),
    high_risk_threshold: String(data.high_risk_threshold),
  });

  const mutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          agent_enabled: agentEnabled,
          ai_enabled: aiEnabled,
          bf_threshold: Number(values.bf_threshold),
          bf_window_seconds: Number(values.bf_window_seconds),
          block_minutes: Number(values.block_minutes),
          rate_limit_per_minute: Number(values.rate_limit_per_minute),
          ai_confidence_threshold: Number(values.ai_confidence_pct) / 100,
          medium_risk_threshold: Number(values.medium_risk_threshold),
          high_risk_threshold: Number(values.high_risk_threshold),
        },
      }),
    onSuccess: () => {
      toast.success("Settings saved. They apply to the next request.");
      void queryClient.invalidateQueries({ queryKey: ["guard", "settings"] });
    },
    onError: () => toast.error("Could not save. Check that high risk starts above medium risk."),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (Number(values.high_risk_threshold) <= Number(values.medium_risk_threshold)) {
      toast.error("High risk must start above medium risk.");
      return;
    }
    mutation.mutate();
  }

  const group = (g: "bf" | "ai" | "risk") =>
    FIELDS.filter((f) => f.group === g).map((f) => (
      <div key={f.key} className="grid gap-1.5">
        <Label htmlFor={f.key}>{f.label}</Label>
        <Input
          id={f.key}
          type="number"
          inputMode="numeric"
          min={f.min}
          max={f.max}
          step={1}
          required
          value={values[f.key]}
          onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
          className="font-mono"
        />
        <p className="text-xs text-muted-foreground">{f.hint}</p>
      </div>
    ));

  return (
    <form onSubmit={submit}>
      <PageHeader title="Settings" description="Tune how sensitive detection is and how long restrictions last. Every change is written to the audit log.">
        <Button type="submit" disabled={mutation.isPending}>
          <Save /> {mutation.isPending ? "Saving…" : "Save settings"}
        </Button>
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Agent" hint="The master switch" action={<Pill tone={agentEnabled ? "success" : "danger"}>{agentEnabled ? "on" : "off"}</Pill>}>
          <div className="grid gap-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
              <div className="min-w-0">
                <Label htmlFor="agent-enabled">Autonomous agent</Label>
                <p className="text-xs text-muted-foreground">When off, attacks are still detected and logged, but nothing is blocked.</p>
              </div>
              <Switch id="agent-enabled" checked={agentEnabled} onCheckedChange={setAgentEnabled} />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
              <div className="min-w-0">
                <Label htmlFor="ai-enabled">AI classifier for chat messages</Label>
                <p className="text-xs text-muted-foreground">When off, prompt injection is judged by pattern rules alone.</p>
              </div>
              <Switch id="ai-enabled" checked={aiEnabled} onCheckedChange={setAiEnabled} />
            </div>
            {group("ai")}
          </div>
        </Panel>
        <Panel title="Brute force and blocks" hint="Login protection">
          <div className="grid gap-4 sm:grid-cols-2">{group("bf")}</div>
        </Panel>
        <Panel title="Risk levels" hint="Scores run from 0 to 100" className="lg:col-span-2">
          <div className="grid gap-4 sm:grid-cols-2">{group("risk")}</div>
        </Panel>
      </div>
    </form>
  );
}

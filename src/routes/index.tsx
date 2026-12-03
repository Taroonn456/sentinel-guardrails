import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Bot, ClipboardCheck, KeyRound, ShieldCheck, Timer } from "lucide-react";
import { Globe, type GlobeArc, type GlobeMarker } from "@/components/guard/Globe";
import { Logo } from "@/components/guard/Logo";
import { WorkflowCard } from "@/components/guard/WorkflowCard";
import { Button } from "@/components/ui/button";
import { TARGET_SITE } from "@/lib/guard/demo";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Safeguard AIOps — Autonomous Safeguard & Guardrails Agent" },
      {
        name: "description",
        content:
          "An autonomous agent that spots brute force logins and prompt injection, scores the risk, acts within strict limits and asks an admin before anything drastic.",
      },
      { property: "og:title", content: "Safeguard AIOps — Autonomous Safeguard & Guardrails Agent" },
      {
        property: "og:description",
        content: "Detects and blocks brute force logins and prompt injection, with admin approvals and a full audit log.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const SOURCES: { label: string; lat: number; lon: number; attack: boolean }[] = [
  { label: "Frankfurt", lat: 50.11, lon: 8.68, attack: true },
  { label: "Singapore", lat: 1.35, lon: 103.82, attack: true },
  { label: "Johannesburg", lat: -26.2, lon: 28.05, attack: true },
  { label: "Tokyo", lat: 35.68, lon: 139.69, attack: true },
  { label: "Delhi", lat: 28.61, lon: 77.21, attack: false },
  { label: "Bengaluru", lat: 12.97, lon: 77.59, attack: false },
  { label: "Kolkata", lat: 22.57, lon: 88.36, attack: false },
  { label: "Chennai", lat: 13.08, lon: 80.27, attack: false },
];
const ARCS: GlobeArc[] = SOURCES.map((s) => ({ from: s, to: TARGET_SITE, tone: s.attack ? "danger" : "success" }));
const MARKERS: GlobeMarker[] = [
  { lat: TARGET_SITE.lat, lon: TARGET_SITE.lon, label: TARGET_SITE.label, tone: "primary" },
  ...SOURCES.map((s): GlobeMarker => ({ lat: s.lat, lon: s.lon, tone: s.attack ? "danger" : "success", ...(s.attack ? { label: s.label } : {}) })),
];

const FEATURES = [
  { icon: KeyRound, title: "Brute force", text: "More than 5 failed logins from one source or on one account in 60 seconds is caught and contained." },
  { icon: Bot, title: "Prompt injection", text: "Pattern rules run first, then an AI classifier returns a label, a confidence and a reason." },
  { icon: ClipboardCheck, title: "Human in the loop", text: "Low and medium risk is handled automatically. High risk waits for an admin to approve." },
  { icon: Timer, title: "Nothing is permanent", text: "Every block expires by itself, can be undone in one click and is written to an audit log." },
];

function Landing() {
  return (
    <div className="console-grid relative min-h-screen overflow-hidden">
      <div
        className="pointer-events-none absolute -right-40 -top-40 size-[44rem] rounded-full opacity-25 blur-3xl"
        style={{ background: "radial-gradient(closest-side, var(--primary), transparent)" }}
        aria-hidden
      />
      <header className="relative z-10 mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
        <Logo />
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard">Open console</Link>
        </Button>
      </header>

      <main className="relative z-10 mx-auto max-w-7xl px-5 pb-20 sm:px-8">
        <section className="grid items-center gap-8 pt-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:pt-12">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              <span className="size-2 rounded-full bg-primary shadow-[0_0_0_4px_color-mix(in_oklab,var(--primary)_22%,transparent)]" />
              Guarding from Mumbai, watching the world
            </p>
            <h1 className="mt-5 text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
              An autonomous agent that <span className="text-gradient-primary">stops attacks</span> and shows its work.
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted-foreground">
              Safeguard watches a login form and an AI chatbot, detects brute force and prompt injection, scores the risk from 0 to 100, and
              acts only within five allowed moves.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild size="lg" className="shadow-[var(--shadow-glow)]">
                <Link to="/dashboard">
                  Open the console <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="ghost">
                <a href="#how">How it decides</a>
              </Button>
            </div>
            <dl className="mt-10 grid max-w-lg grid-cols-3 gap-4">
              {[
                ["5", "allowed actions"],
                ["0–100", "risk score"],
                ["100%", "decisions audited"],
              ].map(([value, label]) => (
                <div key={label}>
                  <dt className="font-mono text-2xl font-medium text-foreground">{value}</dt>
                  <dd className="text-xs text-muted-foreground">{label}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="relative mx-auto w-full max-w-xl">
            <Globe arcs={ARCS} markers={MARKERS} />
            <div className="glass absolute left-0 top-6 hidden rounded-xl px-3 py-2 sm:block">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Frankfurt · brute force</p>
              <p className="flex items-center gap-2 text-sm">
                <ShieldCheck className="size-4 text-success" /> Blocked for 15 min
              </p>
            </div>
            <div className="glass absolute bottom-10 right-0 hidden rounded-xl px-3 py-2 sm:block">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Risk 82 · high</p>
              <p className="text-sm text-warning">Waiting for admin approval</p>
            </div>
          </div>
        </section>

        <section id="how" className="mt-16 scroll-mt-8">
          <WorkflowCard />
        </section>

        <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <div key={f.title} className="glass rounded-2xl p-5">
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-secondary text-primary">
                <f.icon className="size-5" />
              </span>
              <h2 className="mt-4 font-semibold">{f.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}

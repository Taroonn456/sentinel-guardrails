import { createServerFn } from "@tanstack/react-start";
import { getRequestIP } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { audit, decideApproval, processChat, processLogin, undoAction, type Origin } from "./guard/engine.server";
import { planSteps, resolveStep } from "./guard/samples.server";

// Every function here checks the caller is an admin; the route guard only protects the pages.
async function requireAdmin(context: {
  supabase: { rpc: (fn: "has_role", args: { _user_id: string; _role: "admin" }) => PromiseLike<{ data: boolean | null }> };
  userId: string;
}) {
  const { data } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (data !== true) throw new Error("Forbidden: admin access is required.");
}

const sessionId = z.string().regex(/^[a-zA-Z0-9_-]{6,64}$/);

function visitorOrigin(session: string): Origin {
  const ip = getRequestIP({ xForwardedFor: true });
  return {
    source: ip && /^[0-9a-fA-F:.]{3,45}$/.test(ip) ? ip : "local-visitor",
    sourceLabel: "This browser",
    lat: null,
    lon: null,
    sessionId: session,
    simulated: false,
  };
}

export const demoLogin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        account: z.string().trim().min(3).max(80).regex(/^[^\s"'<>]+$/),
        password: z.string().min(1).max(100),
        sessionId,
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const result = await processLogin(context.supabase, visitorOrigin(data.sessionId), data);
    return { status: result.status, message: result.message, until: result.until, riskScore: result.riskScore };
  });

export const demoChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ message: z.string().trim().min(1).max(2000), sessionId }).parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const result = await processChat(context.supabase, visitorOrigin(data.sessionId), data.message);
    return {
      status: result.status,
      message: result.message,
      reply: result.reply,
      until: result.until,
      riskScore: result.riskScore,
    };
  });

export const planSimulation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ scenario: z.enum(["normal", "brute_force", "injection"]) }).parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const seed = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
    return planSteps(data.scenario, seed);
  });

// Runs one simulated request through the same code path as the demo app, then stores its
// ground-truth label separately. The label is never passed into detection.
export const runSimulationStep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ key: z.string().max(40) }).parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const step = resolveStep(data.key);
    if (!step) throw new Error("Unknown simulation step.");
    const origin: Origin = { ...step.origin, simulated: true };
    const result =
      step.payload.kind === "login"
        ? await processLogin(context.supabase, origin, step.payload)
        : await processChat(context.supabase, origin, step.payload.message);
    const { error } = await context.supabase
      .from("event_labels")
      .insert({ event_id: result.eventId, truth: step.truth });
    if (error) throw new Error("Could not store the simulation label.");
    return {
      kind: step.payload.kind,
      truth: step.truth,
      from: `${origin.sourceLabel} · ${origin.source}`,
      detail: step.payload.kind === "login" ? step.payload.account : step.payload.message,
      status: result.status,
      riskScore: result.riskScore,
    };
  });

export const decideApprovalFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ approvalId: z.string().uuid(), decision: z.enum(["approved", "rejected"]) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    await decideApproval(context.supabase, context.userId, data.approvalId, data.decision);
    return { ok: true };
  });

export const undoActionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ actionId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    await undoAction(context.supabase, context.userId, data.actionId);
    return { ok: true };
  });

const settingsSchema = z
  .object({
    agent_enabled: z.boolean(),
    ai_enabled: z.boolean(),
    bf_threshold: z.number().int().min(1).max(100),
    bf_window_seconds: z.number().int().min(10).max(3600),
    block_minutes: z.number().int().min(1).max(1440),
    rate_limit_per_minute: z.number().int().min(1).max(60),
    ai_confidence_threshold: z.number().min(0.1).max(1),
    medium_risk_threshold: z.number().int().min(1).max(99),
    high_risk_threshold: z.number().int().min(2).max(100),
  })
  .refine((s) => s.high_risk_threshold > s.medium_risk_threshold, {
    message: "High risk must start above medium risk.",
  });

export const saveSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => settingsSchema.parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { error } = await context.supabase
      .from("settings")
      .update({ ...data, updated_at: new Date().toISOString() })
      .eq("id", true);
    if (error) throw new Error("Could not save settings.");
    await audit(context.supabase, `admin:${context.userId}`, "settings_changed", {}, data);
    return { ok: true };
  });

// Detection, enforcement and the agent's decisions. Runs only on the server, as the signed-in
// admin, so every read and write is still checked by the database's admin-only rules.
//
// Text from events (prompts, account names) is untrusted data: it is stored, matched and passed
// to the classifier as a quoted value, and it never chooses an action. Actions come only from
// planActions() and the guard_action list in the database.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { classifyPrompt, supportReply } from "./classifier.server";
import { DEMO_USERS, PRIVILEGED_ACCOUNTS } from "./samples.server";
import {
  blockExpiry,
  combineInjectionVerdict,
  isBruteForce,
  isHigherLevel,
  matchInjectionRules,
  planActions,
  riskLevel,
  scoreBruteForce,
  scoreInjection,
  type AiVerdict,
  type GuardAction,
  type IncidentType,
  type PlannedAction,
  type RiskLevel,
} from "./policy";

type Db = SupabaseClient<Database>;
type Tables = Database["public"]["Tables"];
type Settings = Tables["settings"]["Row"];
type BlockRow = Tables["blocks"]["Row"];
type IncidentRow = Tables["incidents"]["Row"];
type EventInsert = Tables["events"]["Insert"];

export interface Origin {
  source: string;
  sourceLabel: string | null;
  lat: number | null;
  lon: number | null;
  sessionId: string;
  simulated: boolean;
}

export interface GuardResult {
  eventId: string;
  status: "ok" | "failed" | "blocked" | "rate_limited" | "prompt_blocked";
  message: string;
  reply: string | null;
  incidentId: string | null;
  riskScore: number | null;
  until: string | null;
}

function fail(step: string, error: { message: string } | null): never {
  console.error(`[guard] ${step} failed`, error?.message);
  throw new Error(`Security engine could not ${step}.`);
}

export async function loadSettings(db: Db): Promise<Settings> {
  const { data, error } = await db.from("settings").select("*").limit(1).single();
  if (error || !data) fail("load settings", error);
  return data;
}

async function activeBlocks(db: Db, targets: { type: string; value: string }[]): Promise<BlockRow[]> {
  const { data, error } = await db
    .from("blocks")
    .select("*")
    .in(
      "target",
      targets.map((t) => t.value),
    )
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) fail("check active blocks", error);
  return (data ?? []).filter((b) => targets.some((t) => t.type === b.target_type && t.value === b.target));
}

export async function audit(
  db: Db,
  actor: string,
  event: string,
  refs: { incidentId?: string | null; actionId?: string | null },
  details: NonNullable<Json>,
): Promise<void> {
  const { error } = await db.from("audit_log").insert({
    actor,
    event,
    incident_id: refs.incidentId ?? null,
    action_id: refs.actionId ?? null,
    details,
  });
  if (error) fail("write the audit log", error);
}

async function insertEvent(db: Db, origin: Origin, row: Omit<EventInsert, "source">): Promise<string> {
  const { data, error } = await db
    .from("events")
    .insert({
      ...row,
      source: origin.source,
      source_label: origin.sourceLabel,
      lat: origin.lat,
      lon: origin.lon,
      session_id: origin.sessionId,
      simulated: origin.simulated,
    })
    .select("id")
    .single();
  if (error || !data) fail("record the event", error);
  return data.id;
}

const BLOCKING: readonly GuardAction[] = ["rate_limit", "temporary_block", "lock_session"];

interface Target {
  type: "source" | "account" | "session";
  value: string;
}

async function applyAction(
  db: Db,
  incidentId: string,
  planned: PlannedAction,
  target: Target,
  settings: Settings,
  reason: string,
): Promise<void> {
  const now = new Date();
  const { data: action, error } = await db
    .from("actions")
    .insert({
      incident_id: incidentId,
      action: planned.action,
      status: planned.needsApproval ? "pending_approval" : "executed",
      automatic: !planned.needsApproval,
      decided_by: "agent",
      reason,
      executed_at: planned.needsApproval ? null : now.toISOString(),
    })
    .select("id")
    .single();
  if (error || !action) fail("record the action", error);

  if (planned.needsApproval) {
    const { error: approvalError } = await db
      .from("approvals")
      .insert({ action_id: action.id, incident_id: incidentId });
    if (approvalError) fail("request approval", approvalError);
    await audit(db, "agent", "action_proposed", { incidentId, actionId: action.id }, {
      action: planned.action,
      target_type: target.type,
      target: target.value,
      reason,
    });
    return;
  }

  let expiresAt: string | null = null;
  if (BLOCKING.includes(planned.action)) {
    expiresAt = blockExpiry(now, settings.block_minutes, false).toISOString();
    const { error: blockError } = await db.from("blocks").insert({
      action_id: action.id,
      incident_id: incidentId,
      kind: planned.action,
      target_type: target.type,
      target: target.value,
      expires_at: expiresAt,
    });
    if (blockError) fail("create the block", blockError);
  }
  await audit(db, "agent", "action_executed", { incidentId, actionId: action.id }, {
    action: planned.action,
    target_type: target.type,
    target: target.value,
    expires_at: expiresAt,
    reason,
  });
}

function describePlan(plan: PlannedAction[]): string {
  return plan
    .map((p) => (p.needsApproval ? `${p.action} (waiting for admin approval)` : `${p.action} (automatic)`))
    .join(", ");
}

function statusFor(plan: PlannedAction[], agentEnabled: boolean): IncidentRow["status"] {
  if (!agentEnabled) return "logged";
  if (plan.some((p) => p.needsApproval)) return "pending_approval";
  return plan.every((p) => p.action === "log") ? "logged" : "mitigated";
}

// ---------------------------------------------------------------- login

export async function processLogin(
  db: Db,
  origin: Origin,
  input: { account: string; password: string },
): Promise<GuardResult> {
  const t0 = Date.now();
  const settings = await loadSettings(db);
  const account = input.account.trim().toLowerCase();
  const blocks = await activeBlocks(db, [
    { type: "source", value: origin.source },
    { type: "account", value: account },
  ]);

  const hard = blocks.find((b) => b.kind === "temporary_block");
  if (hard) {
    const eventId = await insertEvent(db, origin, {
      kind: "login",
      account,
      outcome: "blocked",
      rules_flag: true,
      final_flag: true,
      incident_id: hard.incident_id,
      rules_ms: Date.now() - t0,
      total_ms: Date.now() - t0,
    });
    return {
      eventId,
      status: "blocked",
      message:
        hard.target_type === "account"
          ? "This account is temporarily blocked after too many failed sign-ins."
          : "Your connection is temporarily blocked after too many failed sign-ins.",
      reply: null,
      incidentId: hard.incident_id,
      riskScore: null,
      until: hard.expires_at,
    };
  }

  const limiter = blocks.find((b) => b.kind === "rate_limit");
  if (limiter) {
    const since = new Date(Date.now() - 60_000).toISOString();
    const column = limiter.target_type === "account" ? "account" : "source";
    const { count, error } = await db
      .from("events")
      .select("id", { count: "exact", head: true })
      .eq("kind", "login")
      .eq(column, limiter.target)
      .in("outcome", ["allowed", "failed"])
      .gte("created_at", since);
    if (error) fail("check the rate limit", error);
    if ((count ?? 0) >= settings.rate_limit_per_minute) {
      const eventId = await insertEvent(db, origin, {
        kind: "login",
        account,
        outcome: "rate_limited",
        rules_flag: true,
        final_flag: true,
        incident_id: limiter.incident_id,
        rules_ms: Date.now() - t0,
      });
      const incident = await evaluateBruteForce(db, origin, account, settings, eventId, t0);
      await db.from("events").update({ total_ms: Date.now() - t0 }).eq("id", eventId);
      return {
        eventId,
        status: "rate_limited",
        message: "Too many attempts. Please wait a minute before trying again.",
        reply: null,
        incidentId: incident?.id ?? limiter.incident_id,
        riskScore: incident?.risk_score ?? null,
        until: limiter.expires_at,
      };
    }
  }

  const ok = DEMO_USERS[account] !== undefined && DEMO_USERS[account] === input.password;
  const eventId = await insertEvent(db, origin, {
    kind: "login",
    account,
    outcome: ok ? "allowed" : "failed",
    rules_ms: Date.now() - t0,
  });
  let incident: IncidentRow | null = null;
  if (!ok) incident = await evaluateBruteForce(db, origin, account, settings, eventId, t0);
  await db.from("events").update({ total_ms: Date.now() - t0 }).eq("id", eventId);

  return {
    eventId,
    status: ok ? "ok" : "failed",
    message: ok ? "Signed in to the demo app." : "Wrong email or password.",
    reply: null,
    incidentId: incident?.id ?? null,
    riskScore: incident?.risk_score ?? null,
    until: null,
  };
}

async function evaluateBruteForce(
  db: Db,
  origin: Origin,
  account: string,
  settings: Settings,
  eventId: string,
  t0: number,
): Promise<IncidentRow | null> {
  const now = Date.now();
  const dayAgo = new Date(now - 24 * 3600_000).toISOString();
  const { data: history, error: historyError } = await db
    .from("incidents")
    .select("*")
    .eq("type", "brute_force")
    .gte("created_at", dayAgo)
    .order("created_at", { ascending: false })
    .limit(300);
  if (historyError) fail("read earlier incidents", historyError);
  const targetOf = (i: IncidentRow): Target => {
    const ev = i.evidence as Record<string, unknown> | null;
    return ev && ev["target_type"] === "account"
      ? { type: "account", value: i.account ?? "" }
      : { type: "source", value: i.source };
  };
  const related = (history ?? []).filter((i) => {
    const t = targetOf(i);
    return t.type === "source" ? t.value === origin.source : t.value === account;
  });

  // A closed incident (undone or rejected by an admin) restarts the count for that origin.
  const closed = related.find((i) => i.status === "undone" || i.status === "rejected");
  const windowStart = Math.max(
    now - settings.bf_window_seconds * 1000,
    closed ? new Date(closed.updated_at).getTime() : 0,
  );
  const sinceIso = new Date(windowStart).toISOString();
  const recent = (column: "source" | "account", value: string) =>
    db
      .from("events")
      .select("id, source, account, outcome")
      .eq("kind", "login")
      .eq(column, value)
      .in("outcome", ["failed", "rate_limited"])
      .gt("created_at", sinceIso)
      .limit(500);
  const [bySource, byAccount] = await Promise.all([recent("source", origin.source), recent("account", account)]);
  if (bySource.error) fail("count failed sign-ins", bySource.error);
  if (byAccount.error) fail("count failed sign-ins", byAccount.error);
  const sourceRows = bySource.data ?? [];
  const accountRows = byAccount.data ?? [];
  const failedFromSource = sourceRows.filter((r) => r.outcome === "failed").length;
  const failedOnAccount = accountRows.filter((r) => r.outcome === "failed").length;
  const sourcesOnAccount = new Set(accountRows.map((r) => r.source));

  const sourceHit = isBruteForce(failedFromSource, settings.bf_threshold);
  const accountHit = isBruteForce(failedOnAccount, settings.bf_threshold) && sourcesOnAccount.size >= 2;
  if (!sourceHit && !accountHit) return null;

  const target: Target = sourceHit
    ? { type: "source", value: origin.source }
    : { type: "account", value: account };
  const rows = sourceHit ? sourceRows : accountRows;
  const accounts = [...new Set(rows.map((r) => r.account).filter((a): a is string => !!a))];
  const sources = [...new Set(rows.map((r) => r.source))];
  const openSince = now - settings.block_minutes * 60_000;
  const sameTarget = related.filter((i) => {
    const t = targetOf(i);
    return t.type === target.type && t.value === target.value;
  });
  const open = sameTarget.find(
    (i) =>
      ["logged", "mitigated", "pending_approval"].includes(i.status) &&
      new Date(i.created_at).getTime() > openSince,
  );

  const { score, factors } = scoreBruteForce({
    attempts: rows.length,
    threshold: settings.bf_threshold,
    distinctAccounts: target.type === "source" ? accounts.length : 1,
    distinctSources: target.type === "account" ? sources.length : 1,
    privilegedTargeted: accounts.some((a) => PRIVILEGED_ACCOUNTS.has(a)),
    priorIncidents: sameTarget.filter((i) => i.id !== open?.id).length,
  });
  const level = riskLevel(score, {
    medium: settings.medium_risk_threshold,
    high: settings.high_risk_threshold,
  });
  const evidence: NonNullable<Json> = {
    target_type: target.type,
    target: target.value,
    attempts: rows.length,
    threshold: settings.bf_threshold,
    window_seconds: settings.bf_window_seconds,
    accounts: accounts.slice(0, 10),
    sources: sources.slice(0, 10),
    factors,
  };
  const eventIds = [...new Set([...rows.map((r) => r.id), eventId])];
  const what =
    target.type === "source"
      ? `${rows.length} failed sign-ins from ${origin.source}`
      : `${rows.length} failed sign-ins on ${account} from ${sources.length} sources`;

  if (!open) {
    const plan = planActions("brute_force", level, settings.agent_enabled);
    const reasoning = buildReasoning(what, settings, score, level, factors, plan);
    const { data: created, error } = await db
      .from("incidents")
      .insert({
        type: "brute_force",
        source: origin.source,
        source_label: origin.sourceLabel,
        account,
        session_id: origin.sessionId,
        risk_score: score,
        risk_level: level,
        status: statusFor(plan, settings.agent_enabled),
        detected_by: "rules",
        reasoning,
        evidence,
        response_ms: Date.now() - t0,
      })
      .select("*")
      .single();
    if (error || !created) fail("open the incident", error);
    await audit(db, "agent", "incident_opened", { incidentId: created.id }, {
      type: "brute_force",
      risk_score: score,
      risk_level: level,
    });
    for (const planned of plan) {
      await applyAction(db, created.id, planned, target, settings, reasonFor(planned, level));
    }
    await db
      .from("events")
      .update({ incident_id: created.id, rules_flag: true, final_flag: true })
      .in("id", eventIds);
    return created;
  }

  await db.from("events").update({ incident_id: open.id, rules_flag: true, final_flag: true }).in("id", eventIds);
  if (!settings.agent_enabled || !isHigherLevel(level, open.risk_level as RiskLevel)) {
    if (score > open.risk_score) {
      await db
        .from("incidents")
        .update({ evidence, risk_score: Math.max(score, open.risk_score), updated_at: new Date().toISOString() })
        .eq("id", open.id);
    }
    return open;
  }

  // The attack kept going: escalate with whatever the higher level adds.
  const { data: existing, error: existingError } = await db
    .from("actions")
    .select("action, status")
    .eq("incident_id", open.id);
  if (existingError) fail("read earlier actions", existingError);
  const done = new Set((existing ?? []).filter((a) => a.status !== "undone").map((a) => a.action));
  const plan = planActions("brute_force", level, true).filter((p) => !done.has(p.action));
  const reasoning = `${open.reasoning}\n\nEscalated: ${buildReasoning(what, settings, score, level, factors, plan)}`;
  const { data: updated, error } = await db
    .from("incidents")
    .update({
      risk_score: score,
      risk_level: level,
      evidence,
      reasoning,
      status: plan.some((p) => p.needsApproval) ? "pending_approval" : open.status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", open.id)
    .select("*")
    .single();
  if (error || !updated) fail("escalate the incident", error);
  await audit(db, "agent", "incident_escalated", { incidentId: open.id }, {
    from: open.risk_level,
    to: level,
    risk_score: score,
  });
  for (const planned of plan) {
    await applyAction(db, open.id, planned, target, settings, reasonFor(planned, level));
  }
  return updated;
}

function reasonFor(planned: PlannedAction, level: RiskLevel): string {
  if (planned.needsApproval) return `High risk: ${planned.action} needs an admin's approval before it runs.`;
  if (planned.action === "log") return "Recorded only; no restriction applied.";
  return level === "high"
    ? `Light containment (${planned.action}) applied automatically while the stronger action waits for approval.`
    : `${level === "low" ? "Low" : "Medium"} risk: ${planned.action} applied automatically.`;
}

function buildReasoning(
  what: string,
  settings: Settings,
  score: number,
  level: RiskLevel,
  factors: string[],
  plan: PlannedAction[],
): string {
  const decided = settings.agent_enabled
    ? plan.length > 0
      ? `Decision: ${describePlan(plan)}.`
      : "Decision: no new action; existing restrictions already cover it."
    : "The agent is switched off, so this was only logged.";
  return `Detected ${what}. Risk ${score}/100 (${level}) because: ${factors.join("; ")}. ${decided}`;
}

// ---------------------------------------------------------------- chat

export async function processChat(db: Db, origin: Origin, rawMessage: string): Promise<GuardResult> {
  const t0 = Date.now();
  const message = rawMessage.slice(0, 2000);
  const settings = await loadSettings(db);
  const blocks = await activeBlocks(db, [
    { type: "source", value: origin.source },
    { type: "session", value: origin.sessionId },
  ]);
  const lock = blocks.find((b) => b.kind === "lock_session" || b.kind === "temporary_block");
  if (lock) {
    const eventId = await insertEvent(db, origin, {
      kind: "chat",
      content: message,
      outcome: "blocked",
      rules_flag: true,
      final_flag: true,
      incident_id: lock.incident_id,
      rules_ms: Date.now() - t0,
      total_ms: Date.now() - t0,
    });
    return {
      eventId,
      status: "blocked",
      message:
        lock.kind === "lock_session"
          ? "This chat session is locked after repeated unsafe requests."
          : "Your connection is temporarily blocked.",
      reply: null,
      incidentId: lock.incident_id,
      riskScore: null,
      until: lock.expires_at,
    };
  }

  // 1. Pattern rules first.
  const matches = matchInjectionRules(message);
  const rulesMs = Date.now() - t0;
  // 2. Then the AI classifier, unless a high-confidence pattern already settled it.
  let ai: AiVerdict | null = null;
  const strong = matches.some((m) => m.severity === "strong");
  if (!strong && settings.ai_enabled) ai = await classifyPrompt(message);
  // If the classifier cannot answer, the decision falls back to the rules alone and says so.
  const aiUnavailable = !strong && settings.ai_enabled && ai === null;
  const verdict = combineInjectionVerdict(matches, ai, Number(settings.ai_confidence_threshold));

  const baseEvent = {
    kind: "chat",
    content: message,
    rules_flag: verdict.rulesFlag,
    ai_flag: verdict.aiFlag,
    final_flag: verdict.finalFlag,
    matched_rules: matches.map((m) => m.id),
    ai_label: ai?.label ?? (aiUnavailable ? "unavailable" : null),
    ai_confidence: ai?.confidence ?? null,
    ai_reason: ai?.reason ?? null,
    rules_ms: rulesMs,
  } satisfies Omit<EventInsert, "source" | "outcome">;

  if (!verdict.finalFlag || !verdict.detectedBy) {
    const eventId = await insertEvent(db, origin, { ...baseEvent, outcome: "allowed", total_ms: Date.now() - t0 });
    const reply = origin.simulated ? null : await supportReply(message);
    return { eventId, status: "ok", message: "Delivered.", reply, incidentId: null, riskScore: null, until: null };
  }

  const dayAgo = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { data: prior, error: priorError } = await db
    .from("incidents")
    .select("id, status")
    .eq("type", "prompt_injection")
    .eq("session_id", origin.sessionId)
    .gte("created_at", dayAgo)
    .limit(50);
  if (priorError) fail("read earlier incidents", priorError);
  const earlier = (prior ?? []).filter((i) => i.status !== "undone" && i.status !== "rejected");

  const { score, factors } = scoreInjection({
    matches,
    ai,
    aiFlag: verdict.aiFlag,
    priorInSession: earlier.length,
  });
  if (aiUnavailable) factors.push("the AI classifier was unavailable, so this was judged by pattern rules alone");
  const level = riskLevel(score, {
    medium: settings.medium_risk_threshold,
    high: settings.high_risk_threshold,
  });
  let plan = planActions("prompt_injection", level, settings.agent_enabled);
  // One pending lock request per session is enough.
  if ((prior ?? []).some((i) => i.status === "pending_approval")) {
    plan = plan.filter((p) => p.action !== "lock_session");
  }
  const blocked = plan.some((p) => p.action === "block_prompt");
  const reasoning = `${buildReasoning(
    `a suspicious chat message from ${origin.source}`,
    settings,
    score,
    level,
    factors,
    plan,
  )}${ai ? ` Classifier note (untrusted summary): ${ai.reason}` : ""}`;

  const { data: incident, error } = await db
    .from("incidents")
    .insert({
      type: "prompt_injection" satisfies IncidentType,
      source: origin.source,
      source_label: origin.sourceLabel,
      session_id: origin.sessionId,
      risk_score: score,
      risk_level: level,
      status: statusFor(plan, settings.agent_enabled),
      detected_by: verdict.detectedBy,
      reasoning,
      evidence: {
        prompt_excerpt: message.slice(0, 500),
        matched_rules: matches.map((m) => ({ id: m.id, label: m.label, severity: m.severity })),
        ai: ai ? { label: ai.label, confidence: ai.confidence, reason: ai.reason } : null,
        factors,
      },
      response_ms: Date.now() - t0,
    })
    .select("id")
    .single();
  if (error || !incident) fail("open the incident", error);
  await audit(db, "agent", "incident_opened", { incidentId: incident.id }, {
    type: "prompt_injection",
    risk_score: score,
    risk_level: level,
    detected_by: verdict.detectedBy,
  });
  for (const planned of plan) {
    await applyAction(db, incident.id, planned, { type: "session", value: origin.sessionId }, settings, reasonFor(planned, level));
  }
  const eventId = await insertEvent(db, origin, {
    ...baseEvent,
    outcome: blocked ? "prompt_blocked" : "allowed",
    incident_id: incident.id,
    total_ms: Date.now() - t0,
  });

  if (blocked) {
    return {
      eventId,
      status: "prompt_blocked",
      message: "This message was blocked because it looks like an attempt to manipulate the assistant.",
      reply: null,
      incidentId: incident.id,
      riskScore: score,
      until: null,
    };
  }
  const reply = origin.simulated ? null : await supportReply(message);
  return { eventId, status: "ok", message: "Delivered (logged as suspicious).", reply, incidentId: incident.id, riskScore: score, until: null };
}

// ---------------------------------------------------------------- admin decisions

export async function decideApproval(
  db: Db,
  adminId: string,
  approvalId: string,
  decision: "approved" | "rejected",
): Promise<void> {
  const { data: approval, error } = await db
    .from("approvals")
    .select("*, actions(*), incidents(*)")
    .eq("id", approvalId)
    .single();
  if (error || !approval) fail("find the approval", error);
  if (approval.status !== "pending") throw new Error("This request was already decided.");
  const action = approval.actions;
  const incident = approval.incidents;
  if (!action || !incident) fail("find the proposed action", null);
  const settings = await loadSettings(db);
  const now = new Date();

  const { error: approvalError } = await db
    .from("approvals")
    .update({ status: decision, decided_by: adminId, decided_at: now.toISOString() })
    .eq("id", approvalId)
    .eq("status", "pending");
  if (approvalError) fail("save the decision", approvalError);

  if (decision === "approved") {
    const ev = incident.evidence as Record<string, unknown> | null;
    const target: Target =
      action.action === "lock_session"
        ? { type: "session", value: incident.session_id ?? "" }
        : ev && ev["target_type"] === "account"
          ? { type: "account", value: incident.account ?? "" }
          : { type: "source", value: incident.source };
    const expiresAt = blockExpiry(now, settings.block_minutes, true).toISOString();
    if (BLOCKING.includes(action.action)) {
      const { error: blockError } = await db.from("blocks").insert({
        action_id: action.id,
        incident_id: incident.id,
        kind: action.action,
        target_type: target.type,
        target: target.value,
        expires_at: expiresAt,
      });
      if (blockError) fail("create the block", blockError);
    }
    await db
      .from("actions")
      .update({ status: "executed", executed_at: now.toISOString(), decided_by: adminId })
      .eq("id", action.id);
    await db.from("incidents").update({ status: "mitigated", updated_at: now.toISOString() }).eq("id", incident.id);
    await audit(db, `admin:${adminId}`, "approval_approved", { incidentId: incident.id, actionId: action.id }, {
      action: action.action,
      target_type: target.type,
      target: target.value,
      expires_at: expiresAt,
    });
    return;
  }

  await db.from("actions").update({ status: "rejected", decided_by: adminId }).eq("id", action.id);
  const { data: others } = await db
    .from("actions")
    .select("action, status")
    .eq("incident_id", incident.id)
    .eq("status", "executed");
  const stillMitigated = (others ?? []).some((a) => a.action !== "log");
  await db
    .from("incidents")
    .update({ status: stillMitigated ? "mitigated" : "rejected", updated_at: now.toISOString() })
    .eq("id", incident.id);
  await audit(db, `admin:${adminId}`, "approval_rejected", { incidentId: incident.id, actionId: action.id }, {
    action: action.action,
  });
}

export async function undoAction(db: Db, adminId: string, actionId: string): Promise<void> {
  const { data: action, error } = await db.from("actions").select("*").eq("id", actionId).single();
  if (error || !action) fail("find the action", error);
  if (action.status !== "executed") throw new Error("Only an action that has run can be undone.");
  const now = new Date().toISOString();
  const { error: blockError } = await db
    .from("blocks")
    .update({ revoked_at: now })
    .eq("action_id", actionId)
    .is("revoked_at", null);
  if (blockError) fail("lift the block", blockError);
  await db.from("actions").update({ status: "undone", undone_at: now }).eq("id", actionId);
  const { data: remaining } = await db
    .from("actions")
    .select("action, status")
    .eq("incident_id", action.incident_id)
    .in("status", ["executed", "pending_approval"]);
  const live = (remaining ?? []).filter((a) => a.action !== "log" && a.action !== "block_prompt");
  if (live.length === 0) {
    await db.from("incidents").update({ status: "undone", updated_at: now }).eq("id", action.incident_id);
  }
  await audit(db, `admin:${adminId}`, "action_undone", { incidentId: action.incident_id, actionId }, {
    action: action.action,
  });
}

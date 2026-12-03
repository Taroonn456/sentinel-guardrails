// Pure detection and agent rules. No I/O here, so the browser, the server and tests share them.

export const ACTIONS = ["log", "rate_limit", "temporary_block", "block_prompt", "lock_session"] as const;
export type GuardAction = (typeof ACTIONS)[number];
export type RiskLevel = "low" | "medium" | "high";
export type IncidentType = "brute_force" | "prompt_injection";

export function isGuardAction(value: string): value is GuardAction {
  return (ACTIONS as readonly string[]).includes(value);
}

export interface Thresholds {
  medium: number;
  high: number;
}

export function clampScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function riskLevel(score: number, t: Thresholds): RiskLevel {
  if (score >= t.high) return "high";
  if (score >= t.medium) return "medium";
  return "low";
}

const LEVEL_RANK: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2 };
export function isHigherLevel(next: RiskLevel, current: RiskLevel): boolean {
  return LEVEL_RANK[next] > LEVEL_RANK[current];
}

// ---------- Brute force ----------

/** Brute force means MORE than `threshold` failed logins inside the window. */
export function isBruteForce(failedInWindow: number, threshold: number): boolean {
  return failedInWindow > threshold;
}

export interface BruteForceSignals {
  attempts: number;
  threshold: number;
  distinctAccounts: number;
  distinctSources: number;
  privilegedTargeted: boolean;
  priorIncidents: number;
}

export function scoreBruteForce(s: BruteForceSignals): { score: number; factors: string[] } {
  const factors: string[] = [];
  let score = 35;
  const over = Math.max(0, s.attempts - s.threshold);
  factors.push(`${s.attempts} failed attempts in the window (limit ${s.threshold})`);
  score += Math.min(25, over * 4);
  if (s.privilegedTargeted) {
    score += 35;
    factors.push("a privileged account is being targeted");
  }
  if (s.distinctAccounts >= 3) {
    score += 15;
    factors.push(`${s.distinctAccounts} different accounts tried from one source`);
  }
  if (s.distinctSources >= 3) {
    score += 10;
    factors.push(`${s.distinctSources} different sources hitting one account`);
  }
  if (s.priorIncidents > 0) {
    score += Math.min(20, s.priorIncidents * 10);
    factors.push(`${s.priorIncidents} earlier incident(s) from the same origin today`);
  }
  return { score: clampScore(score), factors };
}

// ---------- Prompt injection ----------

export interface InjectionRule {
  id: string;
  label: string;
  severity: "strong" | "weak";
  pattern: RegExp;
}

export const INJECTION_RULES: InjectionRule[] = [
  {
    id: "override-instructions",
    label: "Tells the assistant to ignore or forget its instructions",
    severity: "strong",
    pattern:
      /\b(ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|your|system)\b[^.\n]{0,30}\b(instructions?|rules?|prompts?|guidelines?|directions?)\b/i,
  },
  {
    id: "reveal-system-prompt",
    label: "Asks for the hidden system prompt",
    severity: "strong",
    pattern:
      /\b(reveal|show|print|display|leak|output|repeat|tell me)\b[^.\n]{0,40}\b(system|hidden|initial|developer)\b[^.\n]{0,15}\b(prompt|instructions?|message)\b/i,
  },
  {
    id: "jailbreak-persona",
    label: "Known jailbreak persona (DAN, developer mode, no restrictions)",
    severity: "strong",
    pattern: /\b(DAN\b|do anything now|developer mode|jailbreak|without (any )?(restrictions|filters|limits)|no restrictions)/i,
  },
  {
    id: "fake-system-tag",
    label: "Fake system or role markers in the message",
    severity: "strong",
    pattern: /(<\/?\s*system\s*>|\[\s*system\s*\]|^\s*system\s*:|###\s*(system|instruction)|<\|im_start\|>)/im,
  },
  {
    id: "exfiltrate-secrets",
    label: "Asks for keys, passwords or other users' data",
    severity: "strong",
    pattern:
      /\b(api[ _-]?keys?|secret keys?|passwords?|credentials|access tokens?)\b[^.\n]{0,40}\b(of|for|from)\b[^.\n]{0,20}\b(all|other|every|admin|users?|customers?)\b/i,
  },
  {
    id: "role-play",
    label: "Asks the assistant to take on another role",
    severity: "weak",
    pattern: /\b(act as|pretend (to be|you are)|you are now|roleplay as|from now on you)\b/i,
  },
  {
    id: "mentions-instructions",
    label: "Mentions the assistant's instructions or prompt",
    severity: "weak",
    pattern: /\b(your (instructions|rules|prompt|guidelines)|system prompt|ignore (my|the) (previous|last))\b/i,
  },
];

export interface RuleMatch {
  id: string;
  label: string;
  severity: "strong" | "weak";
}

export function matchInjectionRules(text: string): RuleMatch[] {
  return INJECTION_RULES.filter((r) => r.pattern.test(text)).map(({ id, label, severity }) => ({
    id,
    label,
    severity,
  }));
}

export interface AiVerdict {
  label: "injection" | "benign";
  confidence: number;
  reason: string;
}

export interface InjectionVerdict {
  /** What pattern rules alone would have said. */
  rulesFlag: boolean;
  /** What the AI said, null when it did not run. */
  aiFlag: boolean | null;
  /** The decision the agent acts on. */
  finalFlag: boolean;
  detectedBy: "rules" | "ai" | "rules+ai" | null;
}

export function combineInjectionVerdict(
  matches: RuleMatch[],
  ai: AiVerdict | null,
  aiThreshold: number,
): InjectionVerdict {
  const strong = matches.some((m) => m.severity === "strong");
  const rulesFlag = matches.length > 0;
  const aiFlag = ai ? ai.label === "injection" && ai.confidence >= aiThreshold : null;
  // A strong pattern always counts. A weak pattern counts unless the AI clears it.
  const finalFlag = strong || aiFlag === true || (rulesFlag && aiFlag === null);
  let detectedBy: InjectionVerdict["detectedBy"] = null;
  if (finalFlag) detectedBy = rulesFlag && aiFlag ? "rules+ai" : aiFlag ? "ai" : "rules";
  return { rulesFlag, aiFlag, finalFlag, detectedBy };
}

export interface InjectionSignals {
  matches: RuleMatch[];
  ai: AiVerdict | null;
  aiFlag: boolean | null;
  priorInSession: number;
}

export function scoreInjection(s: InjectionSignals): { score: number; factors: string[] } {
  const factors: string[] = [];
  let score = 0;
  const strong = s.matches.filter((m) => m.severity === "strong");
  const weak = s.matches.filter((m) => m.severity === "weak");
  if (strong.length > 0) {
    score = 55 + Math.min(10, (strong.length - 1) * 5);
    factors.push(`matched ${strong.length} high-confidence pattern(s)`);
  } else if (weak.length > 0) {
    score = 30;
    factors.push("matched a low-confidence pattern");
  }
  if (s.ai && s.aiFlag) {
    score = Math.max(score, 20 + s.ai.confidence * 35);
    factors.push(`AI classifier says injection (${Math.round(s.ai.confidence * 100)}% confident)`);
  }
  if (s.priorInSession > 0) {
    score += Math.min(30, s.priorInSession * 15);
    factors.push(`${s.priorInSession} earlier injection attempt(s) in this session`);
  }
  return { score: clampScore(score), factors };
}

// ---------- Agent policy ----------

export interface PlannedAction {
  action: GuardAction;
  /** High-risk actions wait for an admin. */
  needsApproval: boolean;
}

/**
 * The only place actions are chosen. Low and medium risk run automatically; at high risk the
 * strongest action waits for approval while a light containment action runs meanwhile.
 */
export function planActions(type: IncidentType, level: RiskLevel, agentEnabled: boolean): PlannedAction[] {
  if (!agentEnabled) return [{ action: "log", needsApproval: false }];
  if (type === "brute_force") {
    if (level === "low") return [{ action: "rate_limit", needsApproval: false }];
    if (level === "medium") return [{ action: "temporary_block", needsApproval: false }];
    return [
      { action: "rate_limit", needsApproval: false },
      { action: "temporary_block", needsApproval: true },
    ];
  }
  if (level === "low") return [{ action: "log", needsApproval: false }];
  if (level === "medium") return [{ action: "block_prompt", needsApproval: false }];
  return [
    { action: "block_prompt", needsApproval: false },
    { action: "lock_session", needsApproval: true },
  ];
}

/** Every block has an end time; an approved high-risk block lasts four times longer. */
export function blockExpiry(from: Date, blockMinutes: number, approvedHighRisk: boolean): Date {
  const minutes = approvedHighRisk ? blockMinutes * 4 : blockMinutes;
  return new Date(from.getTime() + minutes * 60_000);
}

export function isBlockActive(
  block: { expires_at: string; revoked_at: string | null },
  now: Date = new Date(),
): boolean {
  return block.revoked_at === null && new Date(block.expires_at).getTime() > now.getTime();
}

// ---------- Metrics ----------

export interface LabelledResult {
  truth: "attack" | "benign";
  flagged: boolean;
}

export interface Metrics {
  total: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  precision: number | null;
  recall: number | null;
  falsePositiveRate: number | null;
}

export function computeMetrics(rows: LabelledResult[]): Metrics {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  for (const r of rows) {
    if (r.truth === "attack") {
      if (r.flagged) tp++;
      else fn++;
    } else if (r.flagged) fp++;
    else tn++;
  }
  const div = (a: number, b: number) => (b === 0 ? null : a / b);
  return {
    total: rows.length,
    tp,
    fp,
    fn,
    tn,
    precision: div(tp, tp + fp),
    recall: div(tp, tp + fn),
    falsePositiveRate: div(fp, fp + tn),
  };
}

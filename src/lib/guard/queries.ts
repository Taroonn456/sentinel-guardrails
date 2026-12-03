// Read queries for the console. They run in the browser as the signed-in admin; the database
// only returns rows to admins.
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

function unwrap<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (res.error || res.data === null || res.data === undefined) {
    throw new Error(res.error?.message ?? "No data returned");
  }
  return res.data;
}

export const dashboardQuery = queryOptions({
  queryKey: ["guard", "dashboard"],
  queryFn: async () => {
    const now = Date.now();
    const hourAgo = new Date(now - 3600_000).toISOString();
    const dayAgo = new Date(now - 24 * 3600_000).toISOString();
    const [feed, recent, blocks, incidents, pending] = await Promise.all([
      supabase
        .from("events")
        .select("id, created_at, kind, source, source_label, lat, lon, account, content, outcome, final_flag, simulated")
        .order("created_at", { ascending: false })
        .limit(60),
      supabase
        .from("events")
        .select("created_at, final_flag")
        .gte("created_at", hourAgo)
        .order("created_at", { ascending: false })
        .limit(1000),
      supabase
        .from("blocks")
        .select("id, kind, target_type, target, expires_at, created_at, incident_id, incidents(source_label, risk_level, type)")
        .is("revoked_at", null)
        .gt("expires_at", new Date(now).toISOString())
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("incidents")
        .select("id, risk_level, risk_score, type, status, created_at")
        .gte("created_at", dayAgo)
        .order("created_at", { ascending: false })
        .limit(1000),
      supabase.from("approvals").select("id", { count: "exact", head: true }).eq("status", "pending"),
    ]);
    if (pending.error) throw new Error(pending.error.message);
    return {
      feed: unwrap(feed),
      recent: unwrap(recent),
      blocks: unwrap(blocks),
      incidents: unwrap(incidents),
      pendingApprovals: pending.count ?? 0,
    };
  },
});

export const pendingCountQuery = queryOptions({
  queryKey: ["guard", "pending-count"],
  queryFn: async () => {
    const res = await supabase.from("approvals").select("id", { count: "exact", head: true }).eq("status", "pending");
    if (res.error) throw new Error(res.error.message);
    return res.count ?? 0;
  },
});

export const incidentsQuery = queryOptions({
  queryKey: ["guard", "incidents"],
  queryFn: async () =>
    unwrap(
      await supabase
        .from("incidents")
        .select(
          "*, actions(*, blocks(id, expires_at, revoked_at, target_type, target, kind)), events(id, created_at, kind, account, content, outcome, source)",
        )
        .order("created_at", { ascending: false })
        .order("created_at", { referencedTable: "events", ascending: false })
        .limit(12, { referencedTable: "events" })
        .limit(60),
    ),
});

export const auditQuery = (incidentId: string) =>
  queryOptions({
    queryKey: ["guard", "audit", incidentId],
    queryFn: async () =>
      unwrap(
        await supabase
          .from("audit_log")
          .select("id, created_at, actor, event, details")
          .eq("incident_id", incidentId)
          .order("created_at", { ascending: true })
          .limit(100),
      ),
  });

export const approvalsQuery = queryOptions({
  queryKey: ["guard", "approvals"],
  queryFn: async () =>
    unwrap(
      await supabase
        .from("approvals")
        .select("*, actions(id, action, reason), incidents(*)")
        .order("created_at", { ascending: false })
        .limit(100),
    ),
});

export const metricsQuery = queryOptions({
  queryKey: ["guard", "metrics"],
  queryFn: async () =>
    unwrap(
      await supabase
        .from("events")
        .select("id, kind, rules_flag, final_flag, rules_ms, total_ms, event_labels!inner(truth)")
        .order("created_at", { ascending: false })
        .limit(1000),
    ),
});

export const settingsQuery = queryOptions({
  queryKey: ["guard", "settings"],
  queryFn: async () => unwrap(await supabase.from("settings").select("*").limit(1).single()),
});

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** One live subscription for the whole console: new events, incidents and approvals refresh the data. */
export function useGuardLive() {
  const queryClient = useQueryClient();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Bursts of events trigger one refresh, not one per row.
    const refresh = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        void queryClient.invalidateQueries({ queryKey: ["guard"] });
      }, 400);
    };
    const channel = supabase
      .channel(`guard-live-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "events" }, refresh)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "incidents" }, refresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "incidents" }, refresh)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "approvals" }, refresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "approvals" }, refresh)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);
}

/** Current time, refreshed on an interval, for countdowns and "x seconds ago". */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

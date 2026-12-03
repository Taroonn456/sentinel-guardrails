import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Called on a schedule: keeps the forecast cache warm and moves due jobs along.
export const Route = createFileRoute("/api/public/greenops/tick")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { advanceJobs, loadForecast } = await import("@/lib/greenops/engine.server");
        try {
          const forecast = await loadForecast(supabaseAdmin);
          const result = await advanceJobs(supabaseAdmin);
          return Response.json({ ok: true, ...result, forecastStale: forecast.stale });
        } catch (error) {
          console.error("GreenOps tick failed:", error instanceof Error ? error.message : "unknown error");
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});

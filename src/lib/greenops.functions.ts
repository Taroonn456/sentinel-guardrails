import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { advanceJobs, createJob, loadForecast } from "./greenops/engine.server";
import { JOB_TYPES, URGENCIES } from "./greenops/policy";
import { requireAdmin } from "./require-admin.server";

// Every function here checks the caller is an admin; the route guard only protects the pages.

export const getForecast = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    return loadForecast(context.supabase);
  });

export const createJobFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        name: z.string().trim().min(1).max(120),
        type: z.enum(JOB_TYPES),
        urgency: z.enum(URGENCIES),
        durationMinutes: z.number().int().min(1).max(1440),
        energyKwh: z.number().positive().max(100000),
        deadline: z
          .string()
          .max(40)
          .refine((s) => !Number.isNaN(Date.parse(s)), { message: "Deadline is not a valid date." })
          .transform((s) => new Date(s).toISOString()),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    return createJob(context.supabase, context.userId, data);
  });

export const runSchedulerFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    return advanceJobs(context.supabase);
  });

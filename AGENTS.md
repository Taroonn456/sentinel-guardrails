<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- All security data is read and written as the signed-in admin (`context.supabase` on the server, the browser client for reads); never use the service-role client for it. Why: RLS admin-only policies stay the single enforcement point.
- Every server function in `src/lib/guard.functions.ts` calls `requireAdmin` after `requireSupabaseAuth`. Why: route guards protect pages, not functions.
- Actions are chosen only by `planActions()` in `src/lib/guard/policy.ts` and constrained by the `guard_action` enum. Why: event text and AI output are untrusted and must never select an action.
- Detection (`src/lib/guard/engine.server.ts`) never selects from `event_labels`; simulator labels are inserted after `processLogin`/`processChat` return. Why: metrics must be measured against labels the detector cannot see.
- Block expiry is derived at read time from `blocks.expires_at`/`revoked_at` (`isBlockActive`); no scheduled job. Why: avoids polling and keeps expiry exact.
- Pure rules live in `src/lib/guard/policy.ts` (no I/O) and are covered by `src/test/guard-policy.test.ts`; update the test when a rule changes.
- The simulator only accepts step keys issued by `planSteps`; never add a target URL parameter. Why: it must only hit the built-in demo app.
- The admin is assigned by a trigger matching the admin email on sign-up (`assign_admin_by_email`); change it with a migration, not in app code.
- AI calls go through `@lovable.dev/ai-gateway` in `src/lib/guard/classifier.server.ts`; a provider jailbreak-filter refusal is treated as an "injection" verdict, not an error.
- Console pages live under `src/routes/_authenticated/` (client-only). SafeGuard query keys start with `"guard"` so the single live subscription can refresh them; GreenOps keys start with `"greenops"` and refresh by polling.
- GreenOps is a separate module: rules in `src/lib/greenops/policy.ts` (pure, tested by `src/test/greenops-policy.test.ts`), I/O in `src/lib/greenops/engine.server.ts`, whose functions take the database client to act as. Why: the same code serves the signed-in admin and the scheduled callback.
- Only `src/routes/api/public/greenops/tick.ts` uses the service-role client, after `authenticateCronRequest`; GreenOps server functions use `context.supabase` and `requireAdmin` from `src/lib/require-admin.server.ts`. Why: a scheduled call has no signed-in user.
- The start time of a job is chosen only by `planJob()`; savings are stored at planning time and always shown with the "estimated, based on forecast data" label (`EstimateNote`).
- The carbon forecast is read through `loadForecast()`, which refreshes the `carbon_forecasts` cache and returns the last batch with `stale: true` when the service fails; never fetch the forecast API from the browser.
- Dark theme only; status colours are the `success`/`warning`/`danger`/`info` tokens in `src/styles.css`.
- `vercel.json` uses Vercel services mode; every service listed must have its folder in the repo, and a service that calls another reads the target URL from a binding env var, never a hardcoded host. Why: a service pointing at a missing folder fails the deploy.

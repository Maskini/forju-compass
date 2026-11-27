# Persistent API budget

The existing SQLite ledger reserves a conservative maximum **before** each model
call, reconciles known usage once, retains the reservation if usage is unknown,
and rejects further paid calls at the daily cap. Request rate limits remain in
front of it (global 12/minute and 300/day; optional per-IP limits require a trusted
ingress header). This reduces abuse, not denial-of-service risk to zero.

On Render Free, disk contents disappear on restarts, redeploys and idle shutdown.
The SQLite cap is therefore **not durable on that host**. A reset can permit a
second allowance. Health now stays HTTP 200 for liveness even if the budget store
is unavailable, so a budget error does not itself request a restart.

## Activate using the existing Supabase project

No new service/account, provider or paid plan is required. Before enabling:

1. Sign in to the **existing** Supabase project and restore it if paused. Verify
   its project URL and server secret in private Render environment settings.
   The laptop's configured address failed DNS lookup on 27 November 2026; dashboard
   access was not available. Do not assume that connection is usable.
2. Run `supabase/migrations/20261127_compass_budget.sql` in that project's SQL editor.
   It creates only an isolated private schema and two service-role-only RPCs.
   Rerunning is safe; existing tables/documents are untouched.
3. Set `COMPASS_BUDGET_STORE=supabase` in Render and deploy. Keep the existing
   `COMPASS_AI_DAILY_BUDGET_USD=0.25`, `SUPABASE_URL`, and `SUPABASE_SECRET_KEY`
   private and server-side. Do not put keys in GitHub Actions or browser code.
4. Send one synthetic question and verify an OpenAI answer plus a persisted
   reservation. Restart the app and verify that the counter remains. A real remote
   outage must return the catalog fallback with zero OpenAI calls.

The database also enforces its own $0.25/day ceiling; the app cannot raise it by
changing the request. Amounts are integer micro-USD. Its UTC clock controls daily
reset; transactions/row locks handle competing app instances. Unknown outcomes
consume the full reservation. Changing a model/price still requires reviewing the
reservation pricing. This is an application allowance, not an OpenAI account-wide
billing limit and does not include calls made outside Compass.

Only random reservation IDs, UTC days and cost counters reach this existing
database. No visitor questions, IPs, names, conversations or documents are stored
there. When remote admission fails, **there is no SQLite bypass and no paid call**.
The visitor can still use catalog answers. Readiness reports the budget failure;
liveness remains healthy. The first remote request performs the actual RPC check.

## Repeat local checks

```sh
npm test
npm ci --prefix tools/budget-checks --ignore-scripts
npm run test:budget
```

PGlite 0.6.0 runs the actual SQL locally, covering database ceiling, competing
requests, repeated settlement, anonymous access rejection, persistence after
restart and a new UTC day. It is a development dependency only (Apache-2.0,
license in `docs/licenses/pglite.txt`); it is not included in the website runtime.
These tests do **not** prove the migration is installed on live Supabase.

For rollback, revert the release code and choose the prior successful Render
deployment. Do not delete the budget data. If deliberately switching back to
SQLite on ephemeral hosting, the restart-reset limitation returns. To stop paid
calls while investigating, set `COMPASS_LOCAL_ONLY=true`.

References: [Render Free](https://render.com/docs/free),
[Supabase functions](https://supabase.com/docs/guides/database/functions),
[PGlite](https://github.com/electric-sql/pglite).

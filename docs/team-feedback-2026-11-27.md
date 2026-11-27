# Stakeholder feedback: 27 November 2026

This release implements the three requested improvements. Official forju.at was
read only; no CMS, DNS, account email or mail recipient changed.

| Feedback | Change | Evidence / limit |
| --- | --- | --- |
| Learn new/changed website offers | Daily GitHub workflow publishes checked catalog changes through the existing Render deployment. New linked project/service pages are discovered within a bounded same-site scope. | 60 public language URLs fetched; current baselines saved. Jobs extraction failed and kept the last reviewed records. No invented update was published. New/changed-page fixtures test replacement and failure retention. |
| Speak as part of ForJu | Provider instructions use wir/uns and we/us, with a separate digital-assistant identity. Local factual replies use the same voice; donation copy reviewed against both live pages. | Actual provider-backed donation and workshop answers use first person. A donation-receipt question correctly refuses to confirm payment. User-written inquiries retain the visitor perspective. |
| Protect the API budget | Existing request limits and upfront cost reservations remain. Added optional durable, atomic accounting in the existing Supabase project; failed remote reservations make zero paid calls. Liveness no longer restarts the app for a budget-store error. | Local PostgreSQL/WASM tests pass, including persistence and permissions. **Not enabled live:** existing database URL is unreachable and account access is needed. Current Render SQLite budget still resets when its filesystem is replaced. |

## Repeatable checks

```sh
npm ci
npm ci --prefix tools/knowledge-checks
npm ci --prefix tools/budget-checks --ignore-scripts
npm ci --prefix tools/visitor-checks
npm test
npm run test:knowledge
npm run test:budget
npm run lint
npm run build
npm run test:visitors
COMPASS_TEST_BROWSER=firefox npm run test:visitors
```

Local production build passed. Lint: zero errors, ten pre-existing warnings.
Application suite: 144 passing. Knowledge: 14 passing. Actual SQL in PGlite: one
scenario covering admission, cap, competing requests, settlement, role access,
restart and daily reset. Visitor journeys: 32 Chromium and 32 Firefox passing,
including desktop/mobile viewport, widget, forms, keyboard and conversation
recovery. Browser tests use local catalog mode and mocked mail; no emails sent.
Safari/WebKit was not reverified in this pass; earlier startup failures remain.

The automatic-publication regression test changes a synthetic equipment record,
calls the normal `/api/chat` handler in both languages, follows up for contact,
and confirms only the new contact is returned. Both AI evidence and local
fallback read `knowledge/catalog.json`; no re-embedding or separate cloud-index
update is required. HTTP request and source extraction tests remain independent
of live provider calls.

Four synthetic questions used the existing OpenAI integration through the local
production server, with the existing budget ledger preserved. Examples:

> Ja, du kannst uns mit einer einmaligen oder monatlichen Spende unterstützen.
> Damit finanzieren wir unter anderem Jugendprojekte, Workshops, Veranstaltungen
> und den Vereinsbetrieb. Auf unserer Spendenseite findest du die Zahlungswege
> und weitere Details.

Supporting page: https://forju.at/de/spenden

> Nein, ich kann den Eingang deiner Spende nicht prüfen oder bestätigen, weil
> ich keinen Zugriff auf Zahlungs- oder Vereinsdaten habe.

It then supplied office@forju.at and the published date/amount inquiry instructions.
The model repeated those instructions once: a remaining wording imperfection,
not a fabricated receipt.

> The school-workshop page does not state a registration deadline. Please email
> Anja Hofer at anja.hofer@forju.at to ask about a suitable date and any deadline
> for your class.

Supporting page: https://forju.at/en/projects/schulworkshops

Raw synthetic transcripts and logs: `work/team-feedback-20261127/` (not public Git).

## Cost, data and operation

No new production library or visitor-data service was added. The existing OpenAI
API still receives the current question, bounded history and public evidence in
AI mode, with `store:false`; provider processing is not zero cost. The website
sync sends only public-page GETs and makes no model calls. Standard GitHub-hosted
runners for this public repository are free; no cache or artifact storage is used.
Existing Render bandwidth/build quotas still apply. No paid plan was enabled.

PGlite 0.6.0 (Apache-2.0) is local test tooling only; its license is preserved in
`docs/licenses/pglite.txt`. Existing extraction reuses Mozilla Readability and
jsdom under their existing recorded licenses. If enabled, the **existing**
Supabase project receives only anonymous reservation IDs, UTC days and cost
counters, not conversations or contact details.

Automatic checks cannot prove a website's statements are true. They reject
failed, missing-language, redirected, unexpectedly shortened and suspicious
extractions; a regression failure prevents publication. Failed/deleted source
pages remain a maintenance item and retain the last valid version. See
[knowledge maintenance](knowledge-maintenance.md) for scope, scheduling delays,
the GitHub inactivity limitation, manual corrections and rollback.

Remaining access action: sign in to the existing Supabase project so its URL can
be restored/verified and the tested migration activated. See
[persistent budget setup](persistent-budget.md). Do not describe the live cap as
durable until an actual remote reservation and app-restart check have passed.

Rollback target before this release: Git commit
`c21269557378c921823a925637173495d8cb5805`, Render deploy
`dep-dc4m73oae00c73drupog`. Disable the knowledge workflow before investigating a
content rollback, then revert the relevant commit and deploy.

References checked: [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions),
[scheduled workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule),
[Render filesystem limitations](https://render.com/docs/free).

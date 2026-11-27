# Project-answer regression — 27 November 2026

Status: fixed and verified locally; not deployed. This is evidence for a specific
answer-path correction, not a production-readiness certificate.

## What failed

The screenshot's “Welche Projekte gibt es bei ForJu?” refusal matches the
`invalid-evidence` fallback in `/api/chat`. The same question succeeded in the
public `/demo` browser during this investigation, showing that the symptom is
intermittent rather than a permanently missing API connection.

A real-provider local reproduction returned a supported paragraph with five
approved passage references. `parseAssistantAnswer` silently rejected any
paragraph with more than four references, although the schema sent to OpenAI
had no such maximum. The rejected response was reproduced without changing its
wording and saved as a synthetic regression fixture. The screenshot's original
provider payload is unavailable; its exact rejection cannot be retrospectively
proved, but this reproduction reaches the same fallback on the same question.

## Changes

- The JSON schema and validator share limits: six paragraphs, twelve references
  per paragraph, three requested read-more links. Every reference still needs an
  approved record and valid passage. Unknown records, unsafe URLs, unverified
  email addresses and fabricated delivery confirmations remain rejected.
- The existing project overview now includes all nine initiatives shown on the
  live German and English project pages. A listing is distinguished from
  confirmed dates, prices, places or operational availability. Both sources were
  fetched, reviewed in the browser and versioned through the existing review tool.
- A real registration follow-up initially omitted the published email address.
  The instructions now require the verified address or request link for an
  actionable contact/registration answer and prohibit offering a live lookup.
- No UI redesign, deployment, mail sending, new dependency or new data service.

References inspected: https://forju.at/de/projects and
https://forju.at/en/projects. Existing workshop and networking records supply the
follow-up evidence. No private document was added.

## Evidence

| Check | Observed result |
| --- | --- |
| Real provider before fix | German projects answer rejected; English accepted |
| Exact captured answer through `/api/chat` | Regression now passes as an AI answer with the project source |
| Partial response validation | First complete five-reference paragraph can stream; invalid references still rejected |
| First production HTTP run | 8 actual AI answers; 7 checks passed, 1 missing booking email |
| Final production HTTP run | 8/8 passed: German/English projects, workshop/networking follow-ups, typo, paraphrase, unknown event date/price |
| Chrome embedded local demo | Actual streamed project overview visible with approved project link and one project action |
| Unit tests | 136 passed |
| Existing visitor suite | 32 passed, local-only with synthetic visitors |
| Knowledge maintenance tests | 10 passed; all 46 catalog records validate |
| Lint and production build | Pass; lint retains 10 existing warnings |
| Public release of this correction | Not performed |

Raw synthetic evidence is under `work/project-answer-check/` and
`work/assistant-checks/projects.json`. The real-provider checks used the existing
OpenAI integration, `store:false`, an isolated quota database and the unchanged
$0.25 application allowance. The ledger recorded $0.033217 for this investigation;
this is local accounting, not an independently verified invoice. No credentials
or real visitor transcripts appear in the fixture or report.

The source and tone checks are narrow. For example, the final networking answer
correctly refuses an unpublished date/price but its phrase “networking enquiry”
could be clearer: its button opens the networking information page, not a
dedicated booking form. These eight answers do not prove all conversations work.

## Repeat

```sh
npm test
npm run lint
npm run build
npm run test:knowledge
npm run test:visitors
```

For optional real-provider verification, start the production build with the
existing private key in `.env.local` and a dedicated test quota database:

```sh
COMPASS_LOCAL_ONLY=false COMPASS_QUOTA_DB=work/project-answer-check/quota.sqlite \
  node --env-file=.env.local node_modules/next/dist/bin/next start -H 127.0.0.1 -p 4197
```

Then, in another terminal (eight synthetic calls using existing API credits):

```sh
node tools/assistant-checks/live.mjs --live --projects
```

The unchanged unsafe-response fallback still applies to genuinely invalid
evidence. The fix does not replace rejected answers with arbitrary keyword hits.

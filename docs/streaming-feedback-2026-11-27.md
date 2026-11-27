# Response feedback and streaming — 27 November 2026

The reported problem was reproduced on the public demo: the UI showed a static
waiting sentence, and `/api/chat` emitted entire paragraphs. In the measured
German workshop answer, the first event contained 330 characters at 2.38 s;
the second contained 584 characters at 3.02 s, followed by completion at 3.19 s.
This was technically streaming, but did not provide clear ongoing feedback.

## Change

- The same assistant bubble now immediately shows “Compass antwortet …” or
  “Compass is responding…” with three small ForJu-coloured dots.
- After eight seconds without text it says the response is taking longer.
- The provider schema puts evidence before prose. Complete sentences can pass
  the existing evidence/address/price/submission guards before the paragraph
  has finished. No raw JSON, incomplete addresses, or unverified receipt text
  is intentionally streamed. This is sentence streaming, not a fake typewriter
  applied after receiving the complete response.
- The dots remain beside incoming text and disappear on completion or failure.
  Reduced-motion preference disables the animation. Interrupted responses
  retain the visitor's question for retry, without saving unfinished answers.
- Both the standalone chat and the iframe widget use the same component.
  No new dependency, external service, model call, or budget increase.

These remain targeted validation checks, not a proof of semantic entailment for
all possible generated claims. The final answer uses the existing validator and
source links. Reporting/email functionality is unchanged in this pass.

## Repeat

Install the existing root and visitor-test dependencies as documented, then run:

```sh
npm run test:streaming
```

This builds the production app and runs 15 local browser checks in Chromium,
Firefox and Chromium with an iPhone-sized viewport. The provider is a test-only
OpenAI transport adapter; it pauses in the middle of a paragraph until the
browser proves the first sentence is visible. App `/api/chat` and HTTP streaming
are real. No external requests or email sends are made by this suite. Its quota
file is isolated and each case resets only its local request counter.

## Verification

- 140 unit checks passed; lint has zero errors and 10 existing warnings.
- Production build passed.
- All 15 streaming cases passed: DE/EN, standalone/widget, same bubble,
  visible pending state, sentence before completion, close/reopen, slow status,
  reduced motion, interrupted response and retry.
- Memory regressions: 31 passed, one physical-phone restart case skipped.
- Existing visitor suite: 32 passed in Chromium and 32 in Firefox, including
  the separately hosted widget and accessibility checks.
- Streaming timing is tested on the local preview's real iframe. The separate
  origin regression uses a test proxy and does not establish chunk timing.
- One actual provider request through the local production `/api/chat` emitted
  five text updates before completion. Initial status arrived at 71 ms;
  first complete sentence at 6.30 s; completion at 7.36 s. These are individual
  observations, not a latency benchmark or a promise of faster generation.
- Safari/WebKit and physical-phone keyboard/screen-reader behaviour were not
  verified in this pass. Previous WebKit startup failures remain documented.

Local evidence is under `work/streaming/`: browser logs, screenshots, provider
chunk timings and (after release verification) public browser observations.

Deployment continues through the existing GitHub main → Render service.
The previous verified release for rollback is `1096b7e4a9e6e817906318a9b9c2c1b9db1db24f`.
Use the existing Render rollback action, then revert this release commit on main.

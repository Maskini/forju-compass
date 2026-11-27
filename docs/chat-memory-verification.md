# ForJu Compass: browser-profile memory and streaming verification

26 November 2026. Local production build in the existing repository. **Not deployed.**

The suspected cross-visitor memory leak was **not reproduced** in the baseline probe or in the final interleaved browser/model-boundary tests. The baseline did have reproducible recovery and expiry defects. The new implementation passes the specified inclusive 30-minute rule in the tested desktop and phone-sized browsers. This is evidence for these scenarios, not a guarantee against every possible privacy defect.

## Before and after

| Baseline observation | After the change |
| --- | --- |
| Project action visible on welcome | Hidden on welcome/reset/expiry; one existing action beneath the latest completed qualifying response |
| Another tab in the same profile did not resume | Same-site tabs share one browser-profile conversation |
| Typing extended the recovery deadline | Only submitted messages/starters update the activity time |
| Idle chat remained visible after stored data expired | Open-page timer, restore, submit and visibility return enforce expiry |
| Reply was fully buffered | Validated paragraphs arrive before completion in the same bubble |
| Composer was an input, so Shift+Enter could not add a line | Same styled composer uses a textarea: Enter sends, Shift+Enter adds a line |
| Baseline A/B probe did not expose A to B | Interleaved and overlapping A/B requests again showed no cross-context marker |

The four starter labels/order, logo/assets, host launcher, header controls, contact strip, project destination and feedback form were retained. “Problem melden” remains centered between contact and input; the full disclaimer and Beta remain below it. The privacy disclosure was corrected to describe profile-wide recovery. The homepage’s separate external project link was not changed.

## Whose conversation is stored

`lib/chat-memory.ts` validates one `forju-compass:chat:v2` localStorage envelope containing a random conversation ID, last-submission timestamp, pending request identity and bounded chat state. `lib/use-compass-chat.ts` synchronizes tabs through storage events and serializes writes with browser locks. A normal browser restart preserves it when storage is intact. Sharing an anonymous browser profile shares its chat; independent profiles/private contexts/devices do not select a server session by IP.

Eligibility is `now - lastSubmittedAt <= 1_800_000`. Expiry begins at 1,800,001 ms. Reads, drafts and reply chunks never write a newer activity timestamp. A timer expires an open page; visibility/pageshow, restore and submission independently check eligibility. Session/request identity checks reject stale replies. The new-chat control clears active state across tabs. Unsent project recovery is bound to its originating chat; accepted project receipts and unrelated preferences are left intact. Untrustworthy legacy chat timestamps start fresh.

Browser restrictions can block persistence. The fallback then works only in the mounted panel. Third-party storage partitioning can separate an embed on one host from a standalone tab or another host; this change does not bypass browser privacy controls. Expired records are removed on access or while a page is active, not by a background process after the browser has closed.

## Actual model path

1. The chat hook validates active browser memory immediately before submission. It sends the new question, at most four recent exchanges, and optional name/language/topic hints to `/api/chat`.
2. `app/api/chat/route.ts` parses and bounds that request and applies the existing quota. It does not look up a visitor transcript or response cache.
3. `lib/server/assistant.ts` calls `assistantRequest` in `lib/assistant.ts`. The request contains approved public ForJu evidence, explicitly untrusted per-request hints, that request's history and the new question.
4. The OpenAI Responses request has `store:false`, no `conversation`, and no `previous_response_id`. Shared quota/budget/cooldown/health state contains no transcript. There is no server conversation database or sign-in/account switch in this app.
5. With `COMPASS_LOCAL_ONLY=true`, the same parsed request goes through the existing catalog/dialogue handlers without a provider call. The existing visitor suite exercises this path.

The streaming opt-in is `Accept: application/x-ndjson`. Each `text` event is a complete validated paragraph prefix, not raw structured-output tokens; `done` carries the final validated JSON result and status. Existing JSON callers retain their original format/status. Immediate local catalog results are not artificially delayed or presented as model token streaming.

## Evidence and test matrix

| Check | Expected | Observed | Result |
| --- | --- | --- | --- |
| A/B against the same server and network | B starts empty; neither context contains the other's marker | Random markers isolated in transcripts and actual SDK request bodies, including overlapping requests | Pass |
| Refresh, then neutral follow-up | Ordered transcript restored once; earlier context sent | Correct order/count and marker present at model boundary | Pass |
| Second tab, same profile | Resumes and synchronizes the same conversation | Both tabs updated; next request retained own context | Pass |
| Normal browser restart at 20 minutes | Persistent profile resumes | Chrome process closed/reopened with same profile; transcript and boundary retained marker | Pass, desktop |
| Independent 29:59 case | Resume | Transcript and boundary retained marker | Pass |
| Independent 30:00 case | Resume | Transcript and boundary retained marker | Pass |
| Independent 30:00.001 case | Fresh welcome and context | No old marker/history/provider thread in next request | Pass |
| Send at 25, return at 40 minutes | Resume | Both exchanges restored and marker available | Pass |
| Refresh/type/read at 25, return at 31 | Fresh | Timestamp unchanged; old transcript, composer and context absent | Pass |
| Open idle chat and late response | Expire; late result cannot restore | Welcome stayed fresh after the held response was released | Pass |
| Sleeping/background return | Check before accepting a new turn | Visibility handler cleared expired state with timers deliberately suspended | Pass, lifecycle simulated |
| Reset in another tab during a pending response | No stale reply/action/context reappears | Both tabs fresh; release/reload/neutral follow-up did not recover old marker | Pass |
| Immediate typing after reset | New question survives pending-response cancellation | A regression race was fixed; pending-reset and floating-widget checks passed five repetitions each | Pass |
| Legacy/missing activity timestamp | Fresh | Legacy state rejected; unrelated setting and accepted-form sentinel retained | Pass |
| Project rules | Exactly one action only for qualifying submitted visitor intent | Both starters, typed browsing, funding/unrelated/assistant-only mentions, typing, retry/reset/expiry checked | Pass |
| Project and report destinations | Existing forms open and return to conversation | Existing form/edit/resume/feedback controls exercised on desktop and phone viewport | Pass |
| Footer and keyboard | Original order/copy, icon-only accessible Send; Enter/Shift+Enter | DOM order, labels and behavior checked | Pass |
| Streaming | First reply text before completion, same bubble | Real browser and production SDK/route with local SSE provider simulator; DOM node retained through final result | Pass, simulated provider |
| Account switching | Isolate if sign-in exists | No sign-in exists; none introduced | Not applicable |
| Real provider and deployed site | Verify separately | Neither called nor deployed in this task | Untested |

Final checks:

- `npm test`: **134 passed** (baseline: 131).
- `npm run lint`: **0 errors**, 10 existing warnings.
- `npm run build`: **passed**.
- New memory suite: **31 passed**, one duplicate phone restart case skipped because the real persistent-browser restart is exercised on desktop.
- Final desktop/phone UI checks after preserving the single-line placeholder: **6 passed**.
- Existing local-only visitor suite: **32 passed**, including the existing axe checks.
- Focused pending-reset/floating-widget regression: **10 passed** (five repetitions of each).

Older visitor tests were updated where their assumptions contradicted this request: a second same-context tab is no longer treated as a different visitor, and opening the project form first requires a qualifying submitted question. The shared helper now waits for a completed answer rather than the initial streaming placeholder. The floating-widget fixture now permits its newly required local chat POST. The retry assertion is scoped to the chat alert, excluding Next’s separate route announcer. An intermediate run had a 162-second scheduling gap and timed out; the complete rerun with idle sleep inhibited passed without increasing test timeouts. Assertions for existing destinations, form behavior and accessibility were retained.

## Run again

Prerequisites: Node 24, repository dependencies, local Chrome, and the existing visitor-check dependencies (`npm ci --prefix tools/visitor-checks` if not installed). Leave local ports 4199 and 4196 free.

```sh
cd /Users/mohammedmaskini/Documents/forju-compass
npm run test:memory
npm run test:visitors
```

The first command runs unit tests, lint, the production build, then the desktop/phone memory suite. On a Mac, prefix it with `caffeinate -i` to prevent idle sleep during the run. The second runs the existing catalog-only visitor suite against that build.

To repeat the reset race independently:

```sh
npm --prefix tools/visitor-checks test -- --grep 'pending answer|Floating widget' --repeat-each=5
```

`tools/visitor-checks/memory-run.mjs` creates and removes a disposable quota database/profile directory. `memory-provider.mjs` is loaded only by this test server's Node preload. It records the actual SDK request at the transport boundary, synthesizes its response from that request's user messages and emits delayed SSE chunks. Markers are random per visitor and are never inserted into shared evidence or the system prompt. The simulator is stateless across visitors. It blocks non-loopback fetches other than the intercepted OpenAI endpoint; Playwright blocks other browser traffic. No real keys, provider calls, email sends, new services or new dependencies are required.

All timeout enforcement lives in the browser because the backend stores no conversation. Playwright's browser clock controls that layer; backend quota uses its own isolated database and is reset between independent trials. Browser-context isolation, real reloads and a real persistent-profile browser restart were used. A suspended background return was simulated using the browser lifecycle event. Phone results are Chromium viewport/touch emulation, not a physical iPhone keyboard or mobile process restart.

The separate-origin widget fixture uses browser-visible HTTPS origins and locally fulfilled/proxied content; it never contacts or modifies ForJu's public site. Since that proxy buffers responses, the additional `/preview` iframe test verifies actual streaming timing without a response-buffering proxy. No real-provider latency or answer quality claim follows from the synthetic streaming results.

## Local artifacts

- [Focused patch](../work/memory-pass/focused.patch): only this task's changes relative to the inspected workspace snapshot, preserving the pre-existing work.
- [Baseline observations](../work/memory-pass/baseline-browser.json).
- [Final memory browser results](../work/memory-pass/full-browser-results.json) and [model request records](../work/memory-pass/full-model-boundary.jsonl), containing synthetic conversations and public evidence only.
- [Memory browser report](../work/memory-pass/full-browser-report/index.html), with request attachments and screenshots.
- [Existing visitor run](../work/memory-pass/existing-visitors.log) and [reset repetitions](../work/memory-pass/reset-race.log).
- [Desktop embedded stream](../work/memory-pass/screenshots/desktop-embedded-first-paragraph.png) and [phone embedded stream](../work/memory-pass/screenshots/phone-embedded-first-paragraph.png).

No live deployment was performed. Real OpenAI streaming and the hosted widget should receive a small synthetic smoke test when this version is deployed; this pass verifies the browser, application route and actual outgoing model context locally.

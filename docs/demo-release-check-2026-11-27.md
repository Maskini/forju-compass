# Public-demo release checks — 27 November 2026

Target: the existing `https://forju-compass.onrender.com/demo`, GitHub `main`,
Render service `srv-daop3qu0tbcc73f7f6l0`. No official ForJu site installation,
DNS change, new service, or hosting-plan change is included.

## What changed

- Removed the extra general-information notice in both chat surfaces.
- Included the already completed 30-minute browser memory, streamed answers,
  contextual project action, and reviewed project-catalog corrections.
- Fixed keyboard focus after clearing a conversation in Firefox: wait until the
  temporarily disabled clear button is enabled before returning focus.
- Removed internal `[citation]` markers from displayed answers.
- Fixed a reproduced validator false positive: “check whether it was submitted”
  is not a claim that delivery happened. A captured synthetic provider response
  is a regression fixture; adding “It was submitted” still fails validation.
- Made the prompt explicitly require the supporting passage when giving an email
  address, including in guidance paragraphs. Unverified addresses remain blocked.

## Evidence and limits

| Check | Result |
| --- | --- |
| Clean isolated checkout: `npm ci`, production build | Pass |
| Unit/request/validation tests | 137 pass |
| Knowledge maintenance tests | 10 pass |
| Lint | No errors; 10 pre-existing warnings |
| Chromium visitor journeys | 32 pass, desktop and phone viewports |
| Firefox visitor journeys | 32 pass, desktop and phone viewports |
| Memory, expiry, streaming and isolated visitors | 31 pass; physical mobile browser restart not tested |
| Automated WebKit suite | Unable to run: browser process segfaults before opening a page on this Mac; not an application pass or fail |
| Real OpenAI, German and English | Final 8/8 answers pass; 4 additional holdout turns and 4 location-correction repetitions pass |
| Live email delivery | Not exercised; browser delivery scenarios use synthetic responses |
| Actual installation on forju.at | Not performed |

Browser suites use local-only answers, disposable quota stores and blocked
external browser requests. The separate-origin host is fulfilled locally in the
browser; it does not modify forju.at. Phone viewports do not verify a physical
phone keyboard. Firefox automated `fill()` needed a click into the iframe field
first; a click followed by real keystrokes worked. The tests now perform that
visitor-like interaction and assert that the text was entered.

Real-provider checks use synthetic questions through `/api/chat`, the existing
OpenAI account and its unchanged $0.25 local daily allowance. They cover a
teacher's workshop goal, correction from Vienna to Graz, contact follow-up,
unconfirmed date/fee, equipment inquiry, corrected name, inquiry wording and a
request to fabricate delivery. Additional holdout questions cover a misspelled
name, robot project and unrelated pasted instructions. The API uses `store:false`;
questions and recent context still go to OpenAI in AI mode.

The final response set was rechecked after correcting an ASCII-only test assertion that rejected the valid wording “I can’t send”. The answers themselves were unchanged; no extra provider calls were made for that correction.

Earlier real-AI attempts returned safe validation fallbacks. The recorded
submission-language false positive is fixed. Two earlier workshop fallbacks did
not reproduce with payload capture; they are not proven eliminated. This remains
a beta demo, not a claim that every possible answer is reliable. Inspect the
answer text as well as the automated checks.

## Repeat locally

```sh
npm ci
npm --prefix tools/visitor-checks ci --ignore-scripts
npm --prefix tools/knowledge-checks ci --ignore-scripts
npm test
npm run test:knowledge
npm run lint
npm run build
npm run test:visitors
COMPASS_TEST_BROWSER=firefox npm run test:visitors
COMPASS_TEST_BROWSER=webkit npm run test:visitors
mkdir -p work/memory-pass
node tools/visitor-checks/memory-run.mjs
```

Install the matching Playwright browser builds when necessary using
`node tools/visitor-checks/node_modules/playwright/cli.js install firefox webkit`.
The WebKit command above is left repeatable but currently blocked by the local
browser crash. For explicitly authorized real-AI checks, start the isolated
`:4197` production app as documented in `ai-conversation.md`, then run
`node tools/assistant-checks/live.mjs --live`, `--live --holdout`, or
`--live --projects`. These calls can use existing API credits.

## Deployment and rollback

Wait for Render to report the pushed commit as **Live**, then verify the public
widget with a synthetic conversation. The successful pre-release rollback is
commit `7d0b1e93c975836b337e8587f346e68d742ad1a2`, deploy
`dep-dbpjis8ae00c73egh4eg`. Use Render's rollback action for immediate recovery;
then `git revert` the release commit on main and push so the branch agrees.
No secret values or synthetic provider-capture logs belong in the repository.

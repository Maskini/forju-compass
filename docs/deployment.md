# Prototype deployment

## Release status

ForJu maintains the [current demo](https://forju-compass-at.onrender.com/demo)
and [widget](embed.md) separately. The instructions below apply only to
deployments of this prototype. Before publishing, record the last successful
Render deploy and Git commit for your own service.

## Update and rollback

Review a content or code change, run the clean-checkout commands in README,
then merge it into main. Wait for Render to mark the new deploy Live. Check
that /compass-widget.js serves JavaScript and try a German or English follow-up.
For an immediate rollback select the last successful deploy in the existing
Render service’s Events view and roll back to it. Also revert the corresponding
release commit on main using git revert, then push, so the next deploy matches.
Rolling back the initial widget installation removes the launcher. Remove its
footer snippet if reverting permanently. The standalone site keeps its URL.

## Render configuration

`render.yaml` declares a free Node Web Service, repository root, `main` branch,
automatic deployment on commits, `npm ci --include=dev && npm run build`, and
`npm start -- --hostname 0.0.0.0`. Next respects Render's PORT variable.
Node is pinned to 24.21.0. Confirm the service tracks the intended release commit.

Free hosting may sleep when idle and uses ephemeral storage. Existing paid
external API usage is separate from the hosting plan. Do not promise that
OpenAI requests cost zero. Do not enable local-file feedback storage on Render
as though it were durable.

References: https://render.com/docs/deploy-nextjs-app and
https://render.com/docs/blueprint-spec

## Environment variables

No browser-exposed environment variables are required.

For the catalog-only release, set COMPASS_LOCAL_ONLY=true and configure
COMPASS_EMBED_ORIGINS before building, as described in [the embed guide](embed.md).
OpenAI credentials are optional and used only by AI mode. The new conversation
path uses the reviewed public catalog directly and does not need Supabase. See
[AI conversation architecture and live checks](ai-conversation.md) before enabling
it; a key on the laptop does not configure Render.

Optional server-only configuration:
- OPENAI_CHAT_MODEL: keep the priced model from `.env.example`; other overrides fail closed.
- COMPASS_AI_DAILY_BUDGET_USD: conservative daily single-host allowance (default $0.25).
- COMPASS_BUDGET_STORE: `sqlite` by default; `supabase` only after installing the
  migration in the existing project. See [persistent budget setup](persistent-budget.md).
  Render Free's temporary SQLite counter resets with the filesystem; do not call
  it a durable cap. Remote mode fails closed before any paid call.
- RESEND_API_KEY, FEEDBACK_FROM_EMAIL, FEEDBACK_TO_EMAIL: feedback delivery.
- FEEDBACK_IP_HEADER: only a header the hosting proxy reliably overwrites.
- KNOWLEDGE_FEEDBACK_DIR: requires durable private storage; omit on free Render.

Configure [problem reports](feedback.md) separately from project inquiries.
Set `REPORT_TO_EMAIL` and `FORJU_APPROVED_EMAIL` before updating the service.
The report endpoint no longer accepts a project address as a fallback.
Check `feedbackDelivery` and `projectDelivery` independently at `/api/health`.

NODE_ENV=production and NODE_VERSION are set by the Blueprint. Secret values
must only be supplied through Render's private environment settings, never Git.

## Live checks

After deployment verify the script, response headers, allowed and denied
parent origins, and a complete conversation on a physical phone. Verify live
feedback delivery separately with an authorized recipient if enabling email.

### Project draft email
On Review, **Send / Senden** submits the edited draft and optional reply address to
the server. Project inquiries use `FEEDBACK_TO_EMAIL` only.
`PROJECT_FROM_EMAIL` can override the default sender.
A sandbox sender can reach only the registered Resend account.

After saving the setting and redeploying, GET `/api/project-submission` should
return `{"direct":true}`. This checks configuration, not delivery. When the sender is unavailable, the form shows its status and keeps the draft
in the current tab. Pressing Send rechecks availability. Failed sends
retain the draft; retries use the same provider idempotency key for identical
content. A provider ID confirms acceptance for delivery, not inbox receipt.
Use mocked transport for automated tests. Real delivery checks require the user's
explicit request and clearly labelled synthetic messages.

## Trace an email without sending another one

Both mail adapters now write a `[compass-mail]` entry after Resend accepts a
message. It contains only kind (`feedback` or `project`), state (`accepted`),
providerId and timestamp. No form body, address, API key or raw provider error is
logged. The recipient and sender settings above are unchanged.

Find the providerId in the private Render logs, then find that ID in the signed-in
Resend **Emails** dashboard. This works even when the application key is
sending-only. If an existing private key already has read permission, this
optional laptop command prints only delivery metadata:

```sh
node --env-file=.env.local tools/mail-status.mjs PROVIDER_UUID
```

Replace `PROVIDER_UUID` with that message ID. Do not paste an API key into the
command. The tool makes a single authenticated GET to the existing Resend API;
it cannot send or retry a message. A sending-only key receives a clear dashboard
instruction; do not broaden the production key just to run this tool. No new
service, dependency, subscription, paid inference call or automated polling was
added. Lookup remains subject to the existing account's API limits.

`accepted` means the send API acknowledged the message. `delivered` means the
recipient mail server accepted it, not that a person saw it in their inbox.
`bounced`, `failed` or `suppressed` require checking the provider events. Do not
blindly resend: the original may already be delivered. There is no public email
lookup endpoint and no background delivery tracking in Compass.

References checked 9 November 2026:
- https://resend.com/docs/api-reference/emails/retrieve-email
- https://resend.com/docs/dashboard/api-keys/introduction

## Temporary conversation recovery

Chat recovery uses bounded localStorage for one anonymous browser profile/site.
It lasts through refresh and normal browser restart until more than 30 minutes
have passed since the last submitted message. Same-profile tabs share the chat;
private contexts and separate profiles do not. Typing, reading and streamed replies
never renew the timestamp. Reset/expiry invalidate pending replies across tabs.
There is no server conversation database or provider thread to retrieve.
Project details keep their separate temporary tab record, bound to the active
chat when unsent. Accepted forms are left intact. Reports remain in memory only.
Browser storage restrictions may prevent cross-tab/restart recovery. The widget
still returns closed beside the launcher after navigation.
See [embed.md](embed.md) and [repeatable memory checks](chat-memory-verification.md).

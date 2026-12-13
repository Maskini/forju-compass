# ForJu Compass feedback

## Visitor reports

The homepage and embedded panel use the same POST /api/feedback endpoint and
server-configured recipient. Visitors can open a general report or report an
individual answer. The optional checkbox starts unchecked. Selecting it sends
only that question and answer, which the visitor can preview before sending.
The reply email is optional. Error responses preserve the report and its retry
key. Confirmation requires a successful response after the provider accepts
the message. Closing the form returns focus to its opener.

## Local use now

Run `npm run dev` and open http://localhost:3000. Select **Problem melden**, choose a category and enter 10–1000 characters. Optional reply email is validated. With no credentials, **Senden** shows the safe error and preserves the draft; No report is stored for later delivery.

Run checks with `npm test`, `npx tsc --noEmit`, `npm run lint`, and `npm run build`. Tests use a fake email transport and do not send messages. They cover input bounds, malformed requests, header injection, HTML escaping, origin checks, size limits, honeypot, rate limits, idempotency, missing configuration and provider failure. A test success is not evidence of real email delivery.

## Optional real email setup, only when requested

Sending from localhost does not require publishing Compass or changing the official website. It does require a permitted sender at the email provider. Do not change ForJu DNS without the domain administrator's authorization.

Set a sending-only `RESEND_API_KEY` and a verified `FEEDBACK_FROM_EMAIL`
in the private service settings. Never put the key in browser code or Git.

- Set `REPORT_TO_EMAIL` and `FORJU_APPROVED_EMAIL` to the approved team address.
  A missing or mismatched address disables reports. There is no fallback.
- `FEEDBACK_TO_EMAIL` is the project inbox only. Keep the existing approved
  value or leave it unset to disable project submissions. Approve the project
  inbox through the team setting or the provider account address.
- For tests with `onboarding@resend.dev`, set `RESEND_ACCOUNT_EMAIL` to the
  registered address. Only that recipient is available in the
  [sandbox](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain).
  Use a [verified sender](https://resend.com/docs/dashboard/domains/introduction)
  for production.
- Visitors cannot choose recipients. Their optional address is used for replies.

## Verification

Run `npm run build` then `npm run test:mail` to test both forms against
a loopback receiver. Tests cover separate recipients, a report-only sandbox
and retries after a simulated failure. Check the [service status](deployment.md)
before a live delivery test. Verify receipt with an authorized recipient.
Keep real submissions and credentials out of logs.

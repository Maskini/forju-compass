# ForJu Compass

For the production release gate, run `npm run test:release`. See the [release decision and evidence](docs/release-audit.md) and [offline suite instructions](tools/release/README.md). The later [recovery and mail-diagnostics pass](docs/recovery-release.md) records its separate checks and limits.

For browser-profile isolation, exact 30-minute expiry and streamed UI checks, run `npm run test:memory`. See [the memory verification report](docs/chat-memory-verification.md).

Bilingual visitor assistant for ForJu. The standalone page and the embeddable
chat use the same server route and reviewed public knowledge catalog.

[Open the current demo](https://forju-compass-at.onrender.com/demo) · [Install the widget](docs/embed.md) · [Visitor trial guide](docs/visitor-trial.md)

ForJu maintains the live service and its daily knowledge updates separately.
The development commands below apply to this prototype.

## Run a clean checkout

Use Node 24.21.0, then run:

```sh
npm ci --include=dev
npm test
npm run build
npm start -- --hostname 0.0.0.0
```

Next uses PORT (default 3000). No environment file, external provider key,
database import or document upload is needed for catalog-only chat. The server
needs write access to its quota database under work/ (or COMPASS_QUOTA_DB).
External AI is opt-in via COMPASS_LOCAL_ONLY=false and server credentials.
Feedback delivery has separate server-only settings.

See [installation](docs/embed.md), [release and rollback](docs/deployment.md), [updating approved content](docs/public-knowledge.md) and the
[visitor release checks](tools/visitor-checks/README.md).

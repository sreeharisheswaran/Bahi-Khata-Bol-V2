# Deployment and recovery

## Local and hosted configurations

The default process serves a single shop at `127.0.0.1:3000`. Anyone with access to that local session can use the ledger. Set a shop password when multiple people can use the machine. Network bindings require a password. Production mode also requires an exact public HTTPS origin.

| Environment variable | Default and purpose |
|---|---|
| `HOST` | `127.0.0.1`. Bind the native process to the intended interface. |
| `PORT` | `3000`. Integer from 1 to 65535. |
| `DATA_DIR` | The project’s `data` directory. Choose persistent local storage writable by the service account. |
| `NODE_ENV` | Development when omitted. Set to `production` for a hosted shop. |
| `PUBLIC_ORIGIN` | Exact HTTPS origin, such as `https://ledger.example.in`, without a path or trailing slash. Enables Secure cookies and HSTS. |
| `SHOP_PASSWORD` | Private shared credential, 16–1024 characters. Required for production, an external origin, Docker and non-loopback bindings. Use a password manager or secrets manager. |
| `SHOP_NAME` | Optional initial display name. A name saved in Settings takes precedence. |
| `SHOP_ID` | Managed shop identifier, 1–80 ASCII letters, digits, underscores or hyphens. Requires production HTTPS, a private data directory and live mode. The database binds to this identity. |
| `SHOP_BACKUP_KEY` | Managed shop’s durable HMAC signing secret, at least 32 characters. Generate a distinct high-entropy value, store it separately from archives and retain it for recovery. |
| `BACKUP_INTERVAL_HOURS` | Whole hours from 0 to 8760. Defaults to 24 in production and 0 in development. Zero disables the scheduler. |
| `SHOP_DATA_PATH` | Compose host bind source. Defaults to `./data`. Native Node processes use `DATA_DIR`. |
| `SHOPS_FILE` | Optional private registry path for the fleet launcher. A command-line path takes precedence. |
| `DEMO_MODE` | `0`. Set to `1` to open an independent database under `DATA_DIR/demo` and enable the practice controls. |
| `ANTHROPIC_API_KEY` | Optional server-side key for unrecognized text in the management voice assistant and for non-financial conversational polish. Without it, Bahi uses the deterministic multilingual fallback. |
| `LLM_MODEL` | Defaults to `claude-haiku-4-5-20251001`. Select a model available to the configured account. |
| `WHATSAPP_TOKEN` | Optional server-side WhatsApp Cloud API access token. |
| `WHATSAPP_PHONE_NUMBER_ID` | Numeric Meta sender phone-number ID. |
| `WHATSAPP_TEMPLATE` | Approved template name for proactive reminders, with the language variants and parameters described below. |

Keep `.env` private. The application serves an allowlisted set of frontend assets. Configuration responses expose connection status and shop preferences. Service credentials stay on the server.

## Docker

1. Copy `.env.example` to `.env` and set `SHOP_PASSWORD` to a private value.
2. Keep the repository’s `./data` directory on persistent storage. On Linux the container runs as UID 1000 and needs write access to that directory and read access to the original JSON. Set the directory ownership or an appropriate ACL before startup.
3. Run `docker compose up --build -d`.
4. Open **http://127.0.0.1:3000** and sign in. Use `docker compose logs app` for startup errors.

Compose publishes only to the host loopback interface. Its container listens on port 3000 and mounts `./data` at `/app/data`. The host port follows `PORT` in the Compose environment. The image uses Node’s built-ins and runs as the unprivileged `node` user.

For a hosted shop, set `NODE_ENV=production` and `PUBLIC_ORIGIN`, terminate HTTPS at a reverse proxy, preserve the public Host header, and forward to the loopback port. Restrict direct access to the upstream. Allow JSON uploads up to 64 MiB if browser restore is required. Use a process manager or Compose restart policy. Monitor `GET /api/health` and available disk space.

Use a single application instance per shop on a local filesystem with SQLite locking support. Sessions and voice drafts are process-local. Rotating the password requires restarting the service and signing in again. Sessions expire after 12 hours. Login attempts are limited to 10 per 15 minutes per socket peer, and general API requests to 360 per minute. A reverse proxy shares one upstream peer quota across its users.

## Operating a counter

The default PWA launch route is `/`. A visible, signed-in counter begins with its microphone off. A tap starts one recognition cycle. A hold starts after 350 ms and release finishes the turn. A named foreground session resumes after ordinary silence, and retries transient service failures twice. Hiding or freezing the page, navigating away, enabling privacy mode, or signing out stops capture. Returning to the page requires the operator to start listening again.

The browser supplies speech recognition and synthesis. Language selection sets the recognition locale. Available regional voices come from the device. Where Web Audio is available, an analyser samples microphone levels for the visible waveform and releases its tracks when the recognition cycle ends. The app writes no raw audio and stores a generic counter note on a posted entry. The browser’s recognition service controls any provider-side audio processing. In the foreground session the assistant’s name gates commands after transcription.

The counter keeps its short-lived account focus and pending review in tab memory, bound to the shop ID and restore generation. Shop-scoped device preferences survive reload. Offline operations and reconciliation history live in the encrypted IndexedDB outbox. Only opaque shop, generation and request IDs are persisted for a pending online-only receipt lookup. An interrupted online response can be checked after reopening the counter. If the request has no receipt and its original payload is unavailable, check the ledger and explicitly resolve the notice before re-entering it.

When a service-worker update activates, the app offers **Reload app**. It does not automatically reload an active counter. Finish or cancel typed input, reviews, open dialogs and edited forms first; a running sync also blocks the reload action. Posted records remain on the server and queued records remain in the encrypted outbox. The business assistant shares the counter's recognition lifecycle, including release on navigation and suspension.

Only authenticated ledger data supplies briefings. Opening notes appear before 13:00 IST and evening notes from 18:00 IST. Due-today suggestions use the outstanding FIFO installments. These preferences control on-screen notes independently of the consent-based WhatsApp scheduler in shop Settings.

### Conversation routing, memory and provider

The counter classifies each turn in `public/intelligence.js` before it invokes the financial parser. Greetings, casual conversation, shop advice, capability questions and thanks never ask for a customer, amount or action. Financial statements continue through the existing parser, review rules, SQLite engine, audit trail and server acknowledgement. An unknown or ambiguous financial phrase falls back to the parser rather than being forced into conversation.

The active customer reference, pending draft and conversation memory expire after five minutes. They reset on suspension, navigation, privacy mode, sign-in changes, shop changes and restore generations. A pronoun can resolve only to the current customer. Similar or conflicting names require an explicit account selection. Memory is not a receipt and cannot cause a posting.

`ANTHROPIC_API_KEY` is optional. When enabled, only the current text, intent and language for a non-financial turn are sent to `POST /api/conversation`. Ledger rows, balances, customer IDs and credentials stay local. The provider call has a six-second timeout. Missing keys, non-success responses, timeouts and network errors return no text, and the browser keeps the deterministic local reply. The server never exposes the key to the browser.

Conversation status is visible in the counter as Ready, Listening, Understanding, Thinking, Speaking, Needs clarification and Needs your confirmation. Greetings do not play a financial confirmation prompt and do not open the review card.

### Browser voice sessions

Recognition runs only while the web app is visible. A counter session must be started explicitly and stops when the page is hidden. Browser recognition may use an online speech service. Typed commands and the encrypted device outbox remain available when speech is unavailable.

## Run several shops

1. Copy `shops.example.json` to a private `shops.json`. Assign a dedicated data directory, HTTPS hostname, loopback upstream port, shop ID, password environment variable and backup-key variable to each shop. Directory paths are relative to the registry. Existing directories resolve through symlinks. The launcher rejects overlapping paths, duplicate identities, reused passwords and reused signing keys.
2. Set each referenced secret in the launcher environment or private `.env`. Set `backupHours` per shop when needed. Optional `providerEnv` maps an allowed provider setting such as `WHATSAPP_TOKEN` to that shop’s private environment variable name. The launcher passes only the configured provider settings to the worker.
3. Stop any previous writer before moving an existing shop. Keep the entire database directory together. A 2.0 database can bind to its intended managed ID at the first 3.0 start. An already upgraded single-shop database has a generated ID in authenticated `GET /api/state` at `config.shopId`. Use that ID in the registry to adopt it. Create and verify a signed backup after binding. Managed restore requires a matching signed archive.
4. Run `npm run fleet -- ./shops.json`. The supervisor starts an independent process per shop and retries a failed worker with bounded backoff. Give the service account exclusive access to shop data and keys. For OS-level separation, run a separate service account or container per shop, mounting only its own data and supplying only its own secrets.
5. Route each exact public hostname to its assigned upstream. For example, a Caddy configuration for the example registry is shown below. Preserve the browser’s public Host header. Each worker rejects other hostnames. Loopback health probes may read `/api/health`. Sessions, device stores, settings, reports, signing keys and exports stay in the corresponding shop.

```caddy
north.example.in {
    reverse_proxy 127.0.0.1:3101
}
south.example.in {
    reverse_proxy 127.0.0.1:3102
}
```

Back up the private registry and signing keys in your secrets management system. For single-worker maintenance of a managed fleet, supply that worker’s exact `DATA_DIR`, `SHOP_ID`, and `SHOP_BACKUP_KEY`. A registry names variables for the launcher. The maintenance CLI reads the individual worker settings.

## Database and migration

The app uses Node’s built-in SQLite driver, schema version 3, WAL journaling, foreign keys, a five-second busy timeout and FULL synchronous writes. New mutations use immediate transactions. Startup checks an existing database’s integrity and foreign keys. The in-place schema 1/2 upgrade adds missing tables transactionally and retains existing ledger rows and revisions. Dashboard values and reports are derived from the ledger.

| Table | Contents |
|---|---|
| `settings` | One shop profile and its monotonically increasing ledger revision. |
| `customers` | Stable IDs, names, contact numbers, customer languages, last activity and WhatsApp consent. |
| `entries` | Customer reference, type, positive integer paise, optional due date, booking timestamp, note or transcript, void flag and edit version. |
| `history` | Ordered create, import, edit, reverse, delete and undo events. Each event has its timestamp and before/after entry values. Corrections also carry a reason. |
| `receipts` | Unique request identifiers, input fingerprints and completed responses for safe retries. |
| `deliveries` | Durable reminder claims and provider outcomes, unique per customer per IST day. |
| `workspace`, `shop_binding` | Stable shop ID and a random generation called `epoch`. A restore rotates the generation. A managed database persists its required shop identity. |
| `products`, `stock_lots` | SKU, unit, reorder threshold, current quantity and version. Incoming lots retain actual unit cost in paise or an explicit unknown value. |
| `business_events` | Immutable normalized shop operations, impacts, FIFO allocations and request IDs. Restore replays the journal and checks reconstructed costs. |

Stop any legacy JSON writer before the first upgraded startup. Migration validates the complete JSON ledger, preserves customer and transaction IDs, booking times, amounts, due dates, voids and historical balances, and creates starting audit events. Schema creation, import and the version marker commit together. An invalid JSON file or orphaned entry stops startup. Correct a copy of the source or recover a known-good copy before retrying. The original JSON is retained, and a successful SQLite database becomes authoritative on subsequent starts.

SQLite timestamps are Unix milliseconds. Calendar deadlines are real ISO dates interpreted in Asia/Kolkata. Credits and payments are denominated in INR. SQL stores paise, and HTTP uses rupees with up to two decimal places. FIFO allocates payments to the oldest booked credit. Legacy advances stay in the imported accounts. The app prevents a new payment or correction from increasing an overpayment.

A reversal keeps the original booking in the report journal and adds an opposite signed amount at the reversal timestamp. A payment returned today can make today’s net collections negative. Edits, deletes and undos correct the original booking. Statements report opening balance, net credit, net collections and closing balance through the selected date. Weeks begin on Monday.

## Backups

**Settings → Download backup** exports a version 3 JSON archive with the shop ID, customers, entries, profile, audit history, request receipts, reminder claims and stock/expense journal. Managed archives carry an HMAC-SHA-256 signature covering the payload. They contain readable financial data and require private storage. The CLI can create and rehearse a backup independently of the browser.

```sh
node --env-file-if-exists=.env maintenance.js backup ./backups
node --env-file-if-exists=.env maintenance.js verify ./backups/selected-backup.json
```

The CLI takes a transaction-consistent snapshot, writes it in private staging storage and reads it back into a disposable SQLite database. It performs integrity and foreign-key checks, compares the recovered record lists, and then publishes the uniquely named file. Standalone `verify` reads the specified archive and uses a temporary database without opening the live shop.

While the server is running, a one-minute timer checks whether a backup is due. A separate worker verifies the archive ahead of publication under `DATA_DIR/verified-backups/` (under the demo directory in demo mode). Seven scheduled generations are retained. Rotation runs after successful verification and targets scheduled filenames only. At restart the newest in-interval archive is checked again. Disk or verification failure records `backup_failed`, retains existing copies and schedules another attempt. Settings shows the interval, status and most recent verified generation. Keep sufficient space for the archive and a temporary restore, and copy verified archives to encrypted off-device storage. A running SQLite ledger needs a consistent SQLite backup or the complete stopped data directory including WAL files.

**Settings → Restore a JSON backup** shows the number of customers and entries before asking for `RESTORE`. Browser uploads support files up to 63 MiB. The server validates identifiers, references, amounts, dates, archive version and audit chains. It checks the ledger revision, writes and syncs a private `before-restore-*.json` recovery archive in `DATA_DIR`, then replaces the data in one transaction. A validation or database failure leaves the live ledger intact. A successful restore pauses automatic reminders and retains current-day send claims for matching contacts.

Use the CLI for larger files or recovery into a new directory.

```sh
node --env-file-if-exists=.env maintenance.js restore ./backups/selected-backup.json --confirm
```

The printed path identifies the recovery archive. To rehearse a restore, set `DATA_DIR` to a fresh private directory, restore the chosen archive there and start a separate instance on a different port. Compare customer counts, outstanding totals, an individual statement and audit history before switching a service to the recovered directory. A corrupt SQLite file can be retained for investigation while recovery proceeds in the fresh directory.

The CLI can recover a standalone v3 archive’s original shop ID into an empty database. A populated shop rejects a foreign v3 archive. The managed shop requires its configured ID and signing key, including when restoring into an empty directory. Standalone instances can also read original v1 exports. Every restore changes the device sync generation. Unlock devices, inspect their queued work against the recovered ledger and reconcile any reported conflicts. An unacknowledged device entry lives in its encrypted outbox until posting. Export device outboxes separately.

## Logs

The native service emits JSON lines with UTC timestamps. HTTP events include a server-generated request ID, allowlisted operation, HTTP status and duration. The response carries `X-Request-Id`. Bodies, raw URLs, cookies, transcripts, amounts and contact details are excluded. Monitor `request_failed`, `backup_failed`, `backup_previous_invalid`, `reminder_check_failed` and worker restarts. Check `GET /api/health`, backup age and available disk independently. Node can also print runtime warnings to stderr.

## WhatsApp reminders

The in-app queue is available without any provider account. It lists customers with open amounts due today or overdue. Preparing a message is a local operation. Opening the WhatsApp link hands the composed message to the operator. A valid Indian local number receives country code 91. An incomplete legacy number opens the recipient picker.

For automatic sending, configure a WhatsApp Business sender, token and approved template. Its three text body parameters are customer name, shop name and reminder amount in INR, in that order. Enable each customer’s consent for their saved number, then enable automatic sending in Settings. A change of phone number clears the old consent unless the operator explicitly records fresh consent.

The reminder requests the remaining credit due through today. When all deadlines are in the future it uses the next installment. Accounts with only undated credit use the open balance. The preview shows the requested amount alongside the full account balance.

The worker checks once a minute while the process is running, between 09:00 and 20:00 IST. It processes up to 20 eligible accounts per check and claims each customer once per day before contacting Meta. Manual API sending uses the same claim. The API uses an approved template when one is configured. Free-form text requires an eligible WhatsApp conversation window.

`accepted` means Meta returned a message ID. `failed` indicates a rejection. `unknown` means the provider outcome could not be established. An interrupted process may leave a `pending` claim. Check the provider’s records before following up manually. These states prevent a blind retry from sending the same reminder twice. The app links to WhatsApp for manual follow-up and has no delivery-receipt webhook.

## Verification boundaries

The web suite runs with `npm test` on Node 24.13 or later. The final readiness run passed 159 checks using temporary SQLite databases without opening the normal shop ledger. Chrome acceptance passed on Windows with Chrome 158 at 360px, 390px and 1280px, including real IndexedDB encryption, offline reload, reconnection, a reviewed credit, pinned undo, the seeded natural demo conversation, business evidence, multilingual text fallback and preservation of unfinished input during an app update. Counter, dashboard, daily briefing, mobile navigation and light/dark layouts were also inspected in the browser. Current results and physical/provider limits are in `READINESS_REPORT.md`.

Docker Compose configuration validation passed. Container acceptance was attempted but the Docker Desktop Linux engine was not running (`dockerDesktopLinuxEngine` pipe unavailable). Start that engine and rerun `npm run test:docker` before claiming container acceptance.

The automated tests exercise the HTTP server and SQLite on temporary directories. Interface tests use the real frontend modules and server in jsdom. Provider responses, speech callbacks and canvas drawing are simulated in these tests. Test the configured provider account, approved template translations, audio recognition, printed Indic glyphs and target mobile devices when deploying.

Run `npm run test:docker` with a running Linux Docker engine and Compose. The acceptance command builds the actual release image in a unique project, signs in, posts a credit, restarts the service, retries the same receipt and checks the resulting backup. It uses a disposable named volume and test credentials.

For Chromium desktop acceptance, set `BROWSER_BIN` to the Chrome or Edge executable, then run `npm run test:browser`. The runner uses a temporary browser profile and database. It opens the companion, follows the dashboard shortcut, checks installability, stops the HTTP server, reloads from the service worker, enters a customer and two postings, reopens IndexedDB and reconnects. It also checks viewport overflow, font usage, a reviewed counter credit, pinned undo and desktop microphone-denial fallback. Browser installation prompts, physical microphone input and Indic legibility need inspection on the intended device.

For physical speech acceptance, run `npm run demo` and open the practice shop in the intended desktop or mobile browser. Check the permission prompt and visible mic indicator, a named credit, a partial payment, a numeric correction, an interrupted reply and a second similar customer. Switch scripts, deny the mic and use text. Check a locally saved entry through reconnection and match its server receipt to one audit entry. Hide the app during listening and verify that returning to the counter requires a new microphone action. Real microphones, provider delivery and installation prompts require this separate device check.

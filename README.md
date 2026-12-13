# Bahi-Khata Bol

**Voice-first counter companion with a multilingual shop ledger, encrypted offline outbox, and FIFO stock & cash management.**

Bahi-Khata Bol is a build-free Node.js (`>= 24.13.0`) web application and installable Progressive Web App (PWA) built around Node's built-in `node:sqlite` database, native browser ES modules, and deterministic financial accounting. It is designed for small Indian shopkeepers who prefer speaking or typing natural mixed-language counter entries over filling out conventional accounting forms—while keeping every rupee in SQLite strictly server-authoritative, reviewable, and auditable.

> **Core Accounting Rule:** A recognized voice sentence or conversational AI reply is **never** proof that money moved. Spoken commands pass through deterministic routing, account matching, and explicit review before creating a shop-scoped, idempotent operation. The UI marks an entry confirmed only after verifying its server receipt—or explicitly labels it locally queued in the encrypted device outbox.

---

## Table of Contents

- [Key Capabilities](#key-capabilities)
- [Architecture Overview](#architecture-overview)
- [Quick Start](#quick-start)
- [Try the Two-Minute Counter Flow](#try-the-two-minute-counter-flow)
- [Supported Languages](#supported-languages)
- [Configuration & Environment Variables](#configuration--environment-variables)
- [HTTP API & Workspace Routes](#http-api--workspace-routes)
- [Deployment & Operations](#deployment--operations)
- [Testing & Verification](#testing--verification)
- [Clean Submission Packaging](#clean-submission-packaging)
- [Project Structure](#project-structure)
- [Documentation Index](#documentation-index)
- [Operating Limits & Honest Scope](#operating-limits--honest-scope)
- [License](#license)

---

## Key Capabilities

### 1. Voice-First Counter Companion & Text Fallback
- **Flexible Capture Modes:** Tap-to-talk, press-and-hold (350 ms hold), continuous foreground listening (gated by assistant wake name, defaulting to `Bahi`), or direct typed commands (`public/companion.js`, `public/counter-speech.js`).
- **Live Audio & Status Visibility:** Displays real-time Web Audio microphone waveform metering (`AudioContext` + `AnalyserNode`) and clear states (`Ready`, `Listening`, `Understanding`, `Thinking`, `Speaking`, `Needs clarification`, `Needs your confirmation`).
- **Resilient Fallback:** Automatically releases microphone tracks on navigation, tab suspension, privacy mode, or sign-out, suppresses duplicate final speech transcripts, and keeps full deterministic text entry available whenever browser speech recognition or synthesis is denied or unavailable.
- **Bounded Tab Memory:** Keeps 5-minute scoped context (`focus`, `pending`, `last`) for natural follow-ups (e.g., `"Unhone 200 rupaye de diye"`), draft-only revisions (e.g., `"Actually 250 diye the"`), respectful pronouns (`unhone`, `unko`, `uska`), and pinned undo reviews—without ever persisting unconfirmed memory as ledger truth (`public/conversation.js`).

### 2. Deterministic Financial Routing & Optional AI Boundary
- **Safety-First Intent Classification:** `public/intelligence.js` checks financial reads and writes before conversational phrases so greetings or casual chat never trigger an accidental customer/amount prompt, and ambiguous phrases route into `public/parser.js` and `public/matching.js` for field-level clarification.
- **Optional Anthropic Integration (`ANTHROPIC_API_KEY`):** When configured on the server (`lib/integrations.js`), Anthropic is restricted to:
  1. Non-financial conversational replies (`POST /api/conversation`), receiving only the current utterance, intent, and language (zero ledger rows, customer IDs, or credentials);
  2. Unrecognized voice command parsing fallback (`POST /api/command`);
  3. Natural-language query interpretation and read-only explanation formatting (`POST /api/insights`).
  All provider calls enforce a 6-second timeout, fall back to deterministic local rules on error, and have **zero write authority** over the ledger.

### 3. Authoritative SQLite Ledger & Accounting Integrity
- **Zero-Dependency Built-in SQLite:** Runs on Node.js `node:sqlite` (`DatabaseSync`) with schema version 3, `STRICT` tables, WAL journaling, `PRAGMA synchronous=FULL`, `PRAGMA foreign_keys=ON`, a 5-second busy timeout, and `BEGIN IMMEDIATE` write transactions (`lib/store.js`).
- **Integer-Paise & FIFO Allocation:** Stores amounts in integer paise (`lib/validate.js`, `lib/analytics.js`), allocates customer payments against the oldest open credit entries in booking order, and rejects overpayments or stale edits (`409`).
- **Idempotency & Immutable Audit Trail:** Every write binds a stable `requestId` to a canonical payload SHA-256 fingerprint in the `receipts` table (`store.once()`). Retrying the same request returns the original receipt; reusing a request ID with different input is rejected. Corrections (`edit`, `reverse`, `delete`, `undo`) record versioned `history` events with before/after snapshots and reasons.

### 4. Encrypted Offline Outbox & Safe PWA Updates
- **Zero-Build PWA:** Native browser ES modules served with a content-hashed Service Worker (`public/sw.js`, generated by `server.js`) and installable `public/manifest.webmanifest`.
- **Client-Side Encrypted Vault:** Offline queues and cached snapshots are stored in IndexedDB (`bahi-khata-device`) encrypted with **AES-GCM (256-bit)** using keys derived via **PBKDF2-SHA-256 (310,000 iterations)** (`public/vault.js`, `public/device.js`).
- **Explicit Sync & Conflict Reconciliation:** Pending entries display **Saved locally · waiting to sync** until `POST /api/sync` returns a verified matching receipt (`verifiedReceipt()`). Overpayments, similar-name collisions, or restore-generation mismatches (`epoch`) pause replay and surface **Review conflict** rather than silently dropping or overwriting work.
- **Non-Disruptive App Updates:** Activating a new service worker shows a **Reload app** prompt that blocks reload while typed drafts, active reviews, open dialogs, edited forms, or active syncs are in progress.

### 5. Merchandise Inventory, FIFO COGS & Cash Flow
- **Stock & Expenses Workspace (`#business`):** Manage product catalogs (fixed units, unique SKUs, reorder thresholds, low/out-of-stock filters), stock-in lots, paid purchases, stock write-offs, cash sales, and shop expenses (`lib/commerce.js`, `public/business.js`).
- **Preview-Before-Commit & FIFO Costing:** Every movement runs through `POST /api/business/preview` to inspect stock, cash, and FIFO lot cost impacts before `POST /api/business` commits with optimistic product `version`, `shopId`, `epoch`, and `requestId` checks. Missing lot unit costs are surfaced explicitly (`profit: null`, `missingCost`) rather than guessed.

### 6. Morning Intelligence & Traceable Business Brain
- **Daily Briefing (`#morning`):** Computes IST opening/evening summaries, yesterday's closing receivables, collections vs. credit trends, due-today installments, top products, and low-stock warnings (`lib/counter.js`, `lib/brain.js`, `public/morning.js`).
- **Natural-Language Analytics (`#insights`):** `POST /api/insights` answers historical questions about profit, expenses, cash flow, cash sales, collections, overdue accounts, top-selling products, low stock, customer activity, trends, and duplicate/unusual entries—always returning exact IST date bounds, formulas, ledger revision, and paginated source evidence rows (`lib/insights.js`, `public/insights.js`).

### 7. Reminders, Statements & Verified Backups
- **Reminders (`#reminders`):** Prepares localized payment reminders with `wa.me` links, exports `.ics` calendar follow-up reminders locally, and optionally sends template-based messages via the **WhatsApp Cloud API** (`09:00–20:00 IST`) with explicit per-customer opt-in consent and durable once-per-day delivery claims (`lib/reminders.js`).
- **Statements & Exports:** View dated ledger statements (`#reports`) with signed reversals, export formula-guarded UTF-8 CSV (`GET /api/report.csv`), or generate Indic-safe A4 PDF statements directly in the browser via Canvas (`public/pdf.js`).
- **Verified Backups & Recovery:** Supports v3 JSON archives (HMAC-SHA-256 signed for managed shops), automatic scheduled backups verified in a worker thread against a disposable SQLite database (`lib/recovery.js`, `DATA_DIR/verified-backups/`, 7 retained generations), pre-restore safety archives (`before-restore-*.json`), and standalone CLI backup/verify/restore (`maintenance.js`).

---

## Architecture Overview

```mermaid
flowchart LR
  User["Shopkeeper (Mic or Text)"] --> Speech["counter-speech.js (1 Turn Lifecycle)"]
  Speech --> Router["conversation.js & intelligence.js"]
  Router -->|"Conversational Intent"| LocalReply["Deterministic Multilingual Reply"]
  Router -->|"Optional Polish Only"| AI["POST /api/conversation (Anthropic, 6s Timeout)"]
  AI -->|"Display Text Only"| LocalReply
  Router -->|"Financial / Unknown"| Parser["parser.js & matching.js"]
  Parser --> Review["Draft Review Card & Operator Confirmation"]
  Review -->|"Online"| Sync["POST /api/sync (shopId + epoch + requestId)"]
  Review -->|"Offline"| Vault["Encrypted IndexedDB Outbox (AES-GCM + PBKDF2)"]
  Vault -->|"Reconnect Replay"| Sync
  Sync --> Server["server.js + access.js (Auth, Origin, Rate Limit)"]
  Server --> SQLite["SQLite v3 (Paise Ledger, FIFO, Receipts, Audit, Stock)"]
  SQLite --> Views["Verified Receipts, Insights, Briefings & Reports"]
```

For a deeper walkthrough of turn lifecycle, conversation memory bounds, and provider boundaries, see [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Quick Start

### Prerequisites
- **Node.js `>= 24.13.0`** (verified with `v24.13.1`; uses built-in `node:sqlite` and `--env-file-if-exists`)
- No `.env` file, database setup, or API keys are required to run locally or in demo mode.

### 1. Launch the Practice Demo Shop (Recommended First Run)
Starts an isolated practice server on **`http://127.0.0.1:3001`** backed by `data/demo/ledger.sqlite` (seeded automatically once when empty):

```sh
npm run demo
```

> On Windows PowerShell, you can use `npm.cmd run demo`.

The initial demo seed (`store.seedDemo()` in `lib/store.js`) creates:
- **6 synthetic customers** across Hindi, Punjabi, Marathi, and Tamil (`Sharma ji` starting at ₹460, `Gurpreet paaji`, `Patil kaka`, `Meena didi`, `Raju bhai`, `முருகன் அண்ணன்`)
- **3 products** (`Basmati Rice 5kg` / `RICE-5KG`, `Toor Dal 1kg` / `DAL-1KG`, `Mustard Oil 1L` / `OIL-1L`) with opening purchases, cash sales, low-stock flags, and 1 shop expense.

To reset the practice shop back to its initial seed, open **Business dashboard → Settings → Load demo shop** (available only in demo mode).

### 2. Launch the Normal Shop
Starts the primary shop server on **`http://127.0.0.1:3000`** backed by `data/ledger.sqlite`:

```sh
npm start
```

> **Note on `npm test`:** The test suite uses `jsdom` (`devDependencies`). If `node_modules` is not present yet, install it with `npm ci` before running tests. The runtime server itself (`npm start` / `npm run demo`) has **zero external npm dependencies**.

---

## Try the Two-Minute Counter Flow

Open the practice shop (`http://127.0.0.1:3001`), select **Hinglish**, and confirm **Preferences → Review every financial entry** is enabled. You can speak each line or type it directly into the counter composer:

| Step | Utterance / Typed Command | Expected Behavior |
|---|---|---|
| 1 | `Sharma ji ke naam 500 rupaye udhaar likh do.` | Opens a reviewable credit draft for ₹500 on `Sharma ji`. Confirm to receive a **Server confirmed** receipt. |
| 2 | `Unhone 200 rupaye de diye.` | Retains `Sharma ji` from bounded focus and drafts a ₹200 payment without posting yet. |
| 3 | `Actually 250 diye the.` | Updates the unsaved payment draft in place from ₹200 to ₹250 (₹200 is never posted). Confirm once. |
| 4 | `Ab Sharma ji ka kitna balance hai?` | Reports ₹710 (`₹460 + ₹500 − ₹250 = ₹710`) with `Sharma ji` in focus. |
| 5 | `Kaunsa stock jaldi khatam hone wala hai?` | Queries inventory thresholds and displays low-stock items with expandable **Ledger evidence**. |

See [DEMO_SCRIPT.md](DEMO_SCRIPT.md) for the full timed presentation guide and offline/reconciliation rehearsal steps.

---

## Supported Languages

Bahi-Khata Bol provides deterministic localized prompts, parser rules, and voice/UI guidance across **6 conversation options** (`public/counter-copy.js`, `public/language.js`, `public/parser.js`):

More languages will be added

| Code | Language / Script | UI Labels | Voice / Text Commands & Replies |
|---|---|---|---|
| `en` | English | Yes | Yes |
| `hinglish` | Hinglish (Romanized Hindi + English) | — | Yes (Counter default) |
| `hi` | Hindi (`हिन्दी` / Devanagari) | Yes | Yes |
| `pa` | Punjabi (`ਪੰਜਾਬੀ` / Gurmukhi) | Yes | Yes |
| `mr` | Marathi (`मराठी` / Devanagari) | Yes | Yes |
| `ta` | Tamil (`தமிழ்` / Tamil script) | Yes | Yes |

*Note: Spoken microphone recognition and text-to-speech playback depend on your browser and OS speech services; text input supports all languages uniformly.*

---

## Configuration & Environment Variables

Copy [`.env.example`](.env.example) to `.env` when configuring a password-protected, hosted, or provider-connected shop (`npm start` loads `.env` automatically via `--env-file-if-exists=.env`):

| Variable | Default | Purpose & Constraints |
|---|---|---|
| `HOST` | `127.0.0.1` | Bind interface. Non-loopback bindings require `SHOP_PASSWORD`. |
| `PORT` | `3000` | HTTP port (`1`–`65535`). `npm run demo` defaults to `3001` if unset. |
| `DATA_DIR` | `./data` | Persistent storage directory for `ledger.sqlite`, recovery archives, and `verified-backups/`. |
| `NODE_ENV` | `development` | Set to `production` for hosted deployments (requires `PUBLIC_ORIGIN` and `SHOP_PASSWORD`). |
| `PUBLIC_ORIGIN` | *(empty)* | Exact `https://...` origin without path or trailing slash; enables `Secure` cookies and HSTS. |
| `SHOP_PASSWORD` | *(empty)* | Shared shop login password (`16`–`1024` chars). Required for production, Docker, non-loopback `HOST`, or external origin. |
| `SHOP_NAME` | *(empty)* | Optional initial shop display name (Settings overrides this once saved). |
| `SHOP_ID` | *(empty)* | Managed shop ID (`1`–`80` chars `[a-zA-Z0-9_-]`). Requires `NODE_ENV=production`, `PUBLIC_ORIGIN`, `DATA_DIR`, and live mode. |
| `SHOP_BACKUP_KEY` | *(empty)* | Required when `SHOP_ID` is set (`>= 32` chars). Signs managed v3 JSON backups with HMAC-SHA-256. |
| `BACKUP_INTERVAL_HOURS` | `0` (dev) / `24` (prod) | Whole hours (`0`–`8760`) for automatic verified background backups (`0` disables scheduler). |
| `SHOP_DATA_PATH` | `./data` | Host volume path used by `docker-compose.yml`. |
| `SHOPS_FILE` | *(empty)* | Path to a private shop registry JSON for `fleet.js` (CLI arg takes precedence). |
| `DEMO_MODE` | `0` | Set to `1` to isolate storage in `DATA_DIR/demo` and enable `/api/demo/*` routes. |
| `ANTHROPIC_API_KEY` | *(empty)* | Optional server key for conversational polish, fallback voice parsing, and read-only analytics interpretation. |
| `LLM_MODEL` | `claude-haiku-4-5-20251001` | Anthropic model identifier used when `ANTHROPIC_API_KEY` is active. |
| `WHATSAPP_TOKEN` | *(empty)* | Optional Meta WhatsApp Cloud API access token for automated/API reminder sending. |
| `WHATSAPP_PHONE_NUMBER_ID` | *(empty)* | Optional Meta numeric sender phone-number ID. |
| `WHATSAPP_TEMPLATE` | *(empty)* | Approved template name (`[a-z0-9_]{1,128}`) expecting 3 body parameters: customer name, shop name, and amount (INR). |

---

## HTTP API & Workspace Routes

### Frontend Workspace Views (`public/app.js`)
- `#counter` — **Home (Counter Companion)**: voice/text composer, account focus, review cards, quick metrics
- `#overview` — **Dashboard**: receivables summary, 7-day SVG bar/area trend charts, overdue panel, period metrics
- `#customers` & `#customer/<id>` — Customer directory, credit positions, FIFO open items, ledger history
- `#transactions` — Searchable, filterable, paginated ledger with versioned edit/reverse/delete and audit modal
- `#business` — **Stock & expenses**: inventory catalog, SKU/low-stock filters, purchases, cash sales, expenses, FIFO profit
- `#reports` — **Reports**: period/customer statements, CSV download, client-side Canvas PDF export
- `#morning` — **Daily briefing (Morning Intelligence)**: structured briefing cards + voice readout
- `#insights` — **Business assistant**: natural-language business Q&A with formulas and evidence tables
- `#reminders` — **Reminders**: overdue/due-today queue, WhatsApp preview/send, delivery status log
- `#device` — **Device outbox**: passphrase-encrypted offline vault, pending queue, conflict resolution, outbox export/import
- `#settings` — Shop profile, language, auto-remind, backup download/restore, demo reset (in demo mode)

### Core API Endpoints (`/api/*`)
- **Access & Health:** `GET /api/health`, `GET /api/session`, `POST /api/login`, `POST /api/logout`
- **State & Sync:** `GET /api/state`, `POST /api/sync`, `GET /api/counter/brief` (alias `GET /api/morning`), `GET /api/counter/receipt`
- **Ledger & Audit:** `GET /api/customers`, `GET /api/customer`, `POST /api/customer`, `GET /api/transactions`, `POST /api/transactions`, `POST /api/transaction`, `GET /api/audit`
- **Voice & Conversation:** `POST /api/command`, `POST /api/conversation`
- **Merchandise & Analytics:** `GET /api/business`, `POST /api/business/preview`, `POST /api/business`, `POST /api/insights`
- **Reminders, Reports & Recovery:** `GET /api/reminders`, `POST /api/remind`, `POST /api/reminders/send`, `GET /api/report`, `GET /api/report.csv`, `POST /api/settings`, `GET /api/backup`, `POST /api/restore`, `POST /api/demo/seed`, `POST /api/demo/reset`

Full request schemas, body size limits, idempotency rules, and error codes are documented in [API.md](API.md).

---

## Deployment & Operations

### Docker Compose
[`Dockerfile`](Dockerfile) builds on `node:24-alpine` and runs as the unprivileged `node` user. [`docker-compose.yml`](docker-compose.yml) binds to `127.0.0.1:${PORT:-3000}:3000`, mounts `./data` (or `SHOP_DATA_PATH`) at `/app/data`, enforces `SHOP_PASSWORD`, and polls `/api/health`.

```sh
cp .env.example .env
# Edit .env and set SHOP_PASSWORD (16+ characters)
docker compose up --build -d
```

### Multi-Shop Fleet Supervisor (`fleet.js`)
Run multiple isolated shop processes (each with its own `DATA_DIR`, `PORT`, `PUBLIC_ORIGIN`, `SHOP_ID`, `SHOP_PASSWORD`, and `SHOP_BACKUP_KEY`) from a registry matching [`shops.example.json`](shops.example.json):

```sh
cp shops.example.json shops.json
# Populate secrets in environment or .env, then launch:
npm run fleet -- ./shops.json
```

`fleet.js` validates disjoint directory paths, unique ports/hostnames/credentials, and restarts crashed shop workers with exponential backoff behind your TLS reverse proxy (e.g., Caddy or Nginx).

### Backup, Verification & Recovery CLI (`maintenance.js`)
Create transaction-consistent verified backups, validate archives in an isolated temporary SQLite instance, or restore archives larger than the 64 MiB HTTP limit:

```sh
node --env-file-if-exists=.env maintenance.js backup ./backups
node --env-file-if-exists=.env maintenance.js verify ./backups/<archive>.json
node --env-file-if-exists=.env maintenance.js restore ./backups/<archive>.json --confirm
```

See [OPERATIONS.md](OPERATIONS.md) for reverse-proxy setup, logging fields, SQLite schema tables, backup rotation, and WhatsApp template configuration.

---

## Testing & Verification

Install `devDependencies` (`jsdom` `26.1.0`) first if not installed:

```sh
npm ci
```

Run the suites:

```sh
# 1. Core unit, ledger, HTTP, offline sync, UI, voice & submission hygiene suite
npm test

# 2. Real Chromium/Edge CDP browser acceptance (PWA, IndexedDB encryption, offline replay, 360/390/1280px)
# On Windows PowerShell:
#   $env:BROWSER_BIN='C:\Program Files\Google\Chrome\Application\chrome.exe'
npm run test:browser

# 3. Disposable Docker Compose build, login, restart, receipt replay & backup acceptance
# Requires a running Docker Linux engine and Docker Compose
npm run test:docker
```

### Test Files Included
- **Unit & Integration (`test/`):** `brain.test.js`, `commerce.test.js`, `companion.test.js`, `conversation.test.js`, `counter-speech.test.js`, `demo-startup.test.js`, `engine.test.js`, `fleet.test.js`, `http.test.js`, `insights.test.js`, `integrations.test.js`, `offline.test.js`, `parser.test.js`, `pdf.test.js`, `reliability.test.js`, `store.test.js`, `submission.test.js`, `ui.test.js`, `voice.test.js`.
- **Acceptance (`acceptance/`):** `browser.cjs`, `docker.cjs`.

See [READINESS_REPORT.md](READINESS_REPORT.md) for the recorded verification results and caveats (for example, `npm run test:docker` requires an active Docker Desktop Linux engine, and speech recognition tests use simulated browser events rather than a live microphone certification).

---

## Clean Submission Packaging

`scripts/package-submission.cjs` builds a clean, reproducible distribution folder outside the repository using an explicit allowlist, rejects embedded secret patterns, verifies non-empty credentials are absent from `.env.example`, checks source-to-copy SHA-256 hashes, and writes `SUBMISSION_MANIFEST.json`:

```sh
node scripts/package-submission.cjs ../bahi-khata-bol-clean
```

---

## Project Structure

```text
BAHI-KHATA-BOL-FINAL/
├── server.js                    # HTTP server, CSP/security headers, asset allowlist, API router, background workers
├── fleet.js                     # Multi-shop isolated child-process supervisor
├── maintenance.js               # CLI for verified backups, archive verification, and full restores
├── package.json                 # Package metadata, Node >= 24.13.0 engine constraint, npm scripts
├── Dockerfile / docker-compose.yml
├── .env.example                 # Template configuration (credentials intentionally empty)
├── shops.example.json           # Multi-shop fleet registry template
├── demo/
│   └── scenario.json            # Reference expectations for the synthetic practice scenario
├── lib/
│   ├── access.js                # Config validation, origin/host checks, HttpOnly sessions, rate limits
│   ├── analytics.js             # Integer-paise balances, FIFO settlement, summaries, reports, CSV export
│   ├── backup.js                # v3 archive packing/unpacking, HMAC-SHA-256 signing, atomic fsync writes
│   ├── brain.js                 # Morning Intelligence & business analytics calculations
│   ├── commerce.js              # Products, stock lots, FIFO COGS, cash sales, expenses
│   ├── counter.js               # Counter briefing & scoped request-receipt lookup
│   ├── engine.js                # Reviewed /api/command draft session engine
│   ├── insights.js              # Natural-language business question parser & evidence queries
│   ├── integrations.js          # Optional Anthropic & WhatsApp Cloud API wrappers
│   ├── parser.js                # CJS bridge to public/parser.js
│   ├── phrases.js               # Multilingual server-side reminders & voice replies
│   ├── recovery.js              # Worker-thread verified backups & isolated SQLite archive verification
│   ├── reminders.js             # Due-today/overdue queue, consent gating, daily delivery claims
│   ├── store.js                 # SQLite v3 Store, idempotent receipts, audit history, demo seed
│   ├── sync.js                  # Shop/epoch scoping, device sync operations, conflict checks
│   └── validate.js              # Input validation & AppError definitions
├── public/                      # Zero-build native ES modules, stylesheets, PWA manifest & service worker
│   ├── index.html               # App shell markup & update banner
│   ├── app.js                   # Client router, views, charts & navigation
│   ├── companion.js             # Counter Companion UI, mic controls & review workflow
│   ├── conversation.js          # Bounded 5-minute tab context, pronouns, draft revisions & calendar intents
│   ├── intelligence.js          # Deterministic intent router & 6-language local replies
│   ├── parser.js                # Shared multilingual command & date parser (also used by Node)
│   ├── matching.js              # Fuzzy/canonical customer name matching
│   ├── counter-copy.js          # Localized companion copy & onboarding examples
│   ├── counter-speech.js        # Single-turn & foreground speech lifecycle + Web Audio metering
│   ├── vault.js / device.js     # PBKDF2 + AES-GCM IndexedDB outbox, verified receipts & sync flushing
│   ├── accounts.js              # Customer, transaction, audit & reminder views
│   ├── business.js              # Stock & expenses UI
│   ├── morning.js / insights.js # Daily briefing & Business assistant views
│   ├── reports.js / statement.js / pdf.js # Reports & browser-rendered Indic PDF export
│   ├── voice.js                 # Legacy reviewed /#voice route
│   ├── components.js / icons.js / language.js / style.css / counter.css / sw.js
└── scripts/
    └── package-submission.cjs   # Allowlist submission packager & SHA-256 manifest builder
```

---

## Documentation Index

| Document | Contents |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Turn pipeline, routing rules, bounded conversation memory, optional AI boundary, and web workspace design |
| [API.md](API.md) | Complete HTTP API contract, JSON payloads, idempotency, device sync, and status codes |
| [OPERATIONS.md](OPERATIONS.md) | Environment setup, Docker, multi-shop fleet hosting, SQLite schema, backup rotation, logs, and WhatsApp setup |
| [DEMO_SCRIPT.md](DEMO_SCRIPT.md) | Two-minute live counter walkthrough, optional offline sync extension, and longer rehearsal script |
| [PITCH.md](PITCH.md) | Six-minute presenter script and technical architecture talking points |
| [JUDGE_QA.md](JUDGE_QA.md) | Evidence-grounded Q&A covering speech, AI boundaries, FIFO accounting, offline conflicts, and recovery |
| [READINESS_REPORT.md](READINESS_REPORT.md) | Verification run ledger, financial boundary review, and manual rehearsal checklist |
| [HACKATHON_REVIEW.md](HACKATHON_REVIEW.md) | Summary of web workspace consolidation, bug fixes, and voice reliability upgrades |
| [SUBMISSION.md](SUBMISSION.md) | Clean submission startup, SHA-256 verification, and packaging notes |

---

## Operating Limits & Honest Scope

- **Speech Recognition & Synthesis:** Speech capture and TTS rely on browser/OS speech APIs. Accuracy varies across microphones, accents, ambient shop noise, and installed language voices; typed commands remain the authoritative fallback.
- **Data at Rest:** The browser outbox in IndexedDB is encrypted with your device passphrase (`vault.js`), whereas server-side SQLite files (`ledger.sqlite`) and exported JSON backups contain readable financial data and require private/encrypted host storage. Keep your outbox passphrase and off-device server backups separately—there is no passphrase recovery mechanism.
- **External Integrations:** WhatsApp delivery requires configured Meta Cloud API credentials, approved templates, and per-customer consent; `.ics` calendar exports are local files for review/import, not scheduled provider messages. No delivery-receipt webhook is implemented.
- **Tenancy & Access Model:** Each server process operates a single shop using a shared `SHOP_PASSWORD` rather than multi-user staff RBAC. Use `fleet.js` with separate reverse-proxy hostnames for isolated multi-shop deployments.

---

## License

Released under the [MIT License](package.json).

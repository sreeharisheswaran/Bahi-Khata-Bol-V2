# Bahi-Khata Bol 6.0

Counter Companion opens at the shop counter. Tap the microphone or type “Ramesh ke naam 300 likh.” Bahi can record credit, take a partial payment, look up the account and prepare a reminder in the same conversation. **Business dashboard** opens customer management, statements, stock, expenses, reports and settings. Each shop uses its own SQLite database.

## Hackathon quick start

This is a web application and installable PWA. No native SDK or frontend build step is needed.

For a clean submission, begin with [submission startup](SUBMISSION.md). The [readiness report](READINESS_REPORT.md), [six-minute final pitch](PITCH.md) and [judge Q&A](JUDGE_QA.md) document actual verification, presentation and remaining limits.

```sh
npm ci
npm run demo
```

Open **http://127.0.0.1:3001**. The demo command seeds a fresh, separate practice ledger with customers, credit, payments, products, purchases, cash sales and expenses. Later runs preserve the practice ledger. Use **Settings → Load demo shop** to reset the demonstration deliberately. Your normal ledger stays in `data`; demo records live in `data/demo`. Windows PowerShell also supports `npm.cmd run demo`.

The counter opens with four summary figures, a voice or text input and a conversation. The dashboard provides financial trends; **Daily briefing** expands into detailed evidence on demand. Customer accounts, transactions, stock and reports are in the main navigation. The earlier reviewed voice interface is still available at `/#voice`.

Conversation examples and the first-use guide follow the selected language. Tapping an example fills the text field without submitting it. The visible **Account in focus** explains which customer a follow-up refers to, and **Clear account** removes that reference. A reviewed entry has a **Change amount** action. New practice profiles review every financial entry by default.

## Start the shop

Install **Node.js 24.13 or later**. From the project directory run the following command.

```sh
npm start
```

Open **http://127.0.0.1:3000/** for the companion. On Windows PowerShell use `npm.cmd start`. The management dashboard is at `/#overview` and the earlier reviewed voice assistant is at `/#voice`. The server binds to loopback by default. The web application runs with Node’s built-ins and needs no build step or provider key. Node 24.13 may print an experimental warning for its built-in SQLite module.

Stop the previous server before upgrading. Version 6.0 opens the existing 5.0, 4.0 or 3.0 ledger directly with the same SQLite schema, audit history and request receipts. For a file-level safety copy, stop all writers and copy the entire private data directory, including any WAL. An existing SQLite ledger takes precedence over older JSON. If only `data/ledger.json` exists, the first import preserves that file. A fresh directory opens an empty shop. Close older installed-app tabs and reopen online to pick up the new app shell.

For optional configuration, copy `.env.example` to `.env` and restart `npm start`. On Windows use `Copy-Item .env.example .env`. On macOS or Linux use `cp .env.example .env`. Existing process environment variables take precedence.

## Work at the counter

Tap the microphone for one turn, or hold it until you have finished speaking. **Start counter session** keeps listening while the shop is visible. Address each command to the assistant by name during that session. The orb shows when the microphone is listening. Tap it during a spoken reply to interrupt. **Stop counter session** releases the microphone. The text field accepts the same language and follow-ups.

| At the counter | What happens |
|---|---|
| “Ramesh ka hisaab bata.” | Shows the selected account’s balance. Ledger evidence includes the calculation and a link to the statement while online. |
| “Aur 200 diye usne.” | Reviews a ₹200 payment for the account in focus. “Actually 150” replaces the draft amount. |
| “Unhone 200 rupaye de diye.” → “Actually 250 diye the.” | Reviews a ₹200 payment for the focused account, then replaces that unsaved amount with ₹250. A correction fragment cannot edit an already recorded entry. |
| “Aur 100 likh.” | Reviews a credit on that account. A missing or expired account reference prompts for the name. |
| “Kal 200 diye the na?” | Checks yesterday’s payment postings for that customer and shows the net payments and matching records. |
| “Aaj kitna paisa aaya?” | Reads the shop’s collections. Asking about a named customer reads that customer’s day statement. |
| “Sabse zyada udhaar kiske paas hai?” | Finds the largest positive balance and includes tied accounts. |
| “Ramesh ko yaad dila dena.” | Prepares a reminder for the operator to open and review. |
| “Kal unko payment reminder bhejna.” | Prepares a downloadable calendar follow-up for the focused customer. Import and review it in your calendar; no WhatsApp message is sent or scheduled by this command. |
| “Galti ho gayi, pichhla entry hata.” | Shows the precise customer, amount and transaction type to approve for undo. |

**Posting money.** A simple affirmative command with one exact, unique customer, one valid amount and an explicit transaction type can post immediately. Spoken input also needs a final recognition confidence of at least 0.85. When the recognizer supplies competing plausible transcripts, Bahi asks you to repeat the turn. Unreported confidence, similar names, pronouns, a due date, a recent matching entry and a new credit account take the review path. When the type or amount is unclear, Bahi asks for it. Use **Change due date** on a credit review to revise or remove the date. Use **Preferences → Review every financial entry** to review even a clear named command. **Undo this entry** always reviews the specific original posting.

**Conversation and privacy.** Choose Hindi, Hinglish, English, Punjabi, Marathi or Tamil. Preferences include the assistant’s name, regional device voice and formality. Turn voice replies off for a quiet counter. Privacy mode stops recognition and speech, clears the current conversation and keeps just the latest typed reply visible. The normal conversation retains up to twelve messages in this tab. Account references and drafts expire after five minutes and reset on suspension, navigation away, sign-in or a change of shop or restore generation.

**Daily briefings.** Opening outstanding, due-today suggestions and evening credit and collections are quiet, independently configurable notes. Yesterday’s closing sums each account’s positive closing balance. Due amounts come from outstanding credit after FIFO payment allocation. Briefings stay out of the way during listening, speaking, review and privacy mode. **Business dashboard** remains one tap away while connected.

## Conversation, memory and AI

Every turn passes through the central router in `public/intelligence.js` before financial parsing. The router distinguishes greetings, casual conversation, general questions, shop assistance, customer lookup, credit, payment, balance queries, daily reports, customer management, clarification and unknown input.

| Say | Route |
|---|---|
| “Hello Bahi, how are you?” | Greeting with a natural reply. No financial fields are requested. |
| “Business is slow today.” | Casual conversation. No ledger entry is created. |
| “What should I do to increase sales?” | Shop assistance with practical suggestions. |
| “Ramesh paid 200.” | Payment intent, then the existing review or posting rules. |
| “How much does Ramesh owe?” | Read-only balance query. |

Conversation is never treated as proof of a transaction. Only a successful call through the existing server engine can report a posting, and a queued offline operation remains explicitly waiting for acknowledgement.

The conversation remembers the active customer for five minutes. A follow-up such as “He paid 200” can resolve that customer, but a new name, a changed shop, a restore generation, navigation, suspension, privacy mode or expiry clears the reference. Ambiguous or conflicting names ask for a choice instead of guessing.

Conversational replies work without an AI key from a deterministic multilingual fallback. If `ANTHROPIC_API_KEY` is configured, the server may optionally polish only non-financial conversation through `POST /api/conversation`. It sends the current conversational text, intent and language, never ledger rows, balances, customer IDs or credentials. A provider timeout, error or missing key silently keeps the local reply. The interface does not claim that a model was used when the fallback answered.

## Work in the ledger

| Screen | What you can do |
|---|---|
| Overview | See outstanding credit, today’s and this month’s collections, customer counts, seven days of activity, upcoming dues and recent entries. All business dates use India Standard Time. |
| Customers | Create or edit a contact, choose a reminder language, record consent, search by name or phone, filter by balance status and sort by name, balance or activity. |
| Customer details | Inspect open credit remaining after FIFO payment allocation, record a partial payment, review the account history, prepare a reminder or open a statement. |
| Transactions | Record credit and payments in rupees and paise. Search and filter the paged ledger. Open a row to read its audit history, edit, delete or reverse it with a reason. |
| Voice assistant | Speak or type a command. Answer follow-up questions, select the intended customer, adjust a due date, then confirm or cancel. Spoken replies can be turned off. |
| Reminders | Review amounts due today and overdue. Preview a localized message, read it aloud, choose a WhatsApp recipient or send through a configured business account. |
| Reports | Select a day, week, month or all dates through a chosen day. Download a business report or customer statement as CSV or a multipage PDF. |
| Device outbox | Enable encrypted offline access, add customers, edit contacts, record credit or partial payments, reconcile conflicts and export pending device records. |
| Business assistant | Ask “How much did I collect today?”, “Monthly summary”, “Who is overdue?” or “Unusual transactions this month”. Inspect the period, formula, ledger revision and supporting records. |
| Stock & expenses | Create products and reorder thresholds. Review purchases, stock movements, cash sales and expenses before posting. Inspect FIFO costs, cash flow and the trading result. |
| Settings | Set the shop name, default language, device theme and ledger-label language. Download and restore backups and configure automatic reminders. |

**Corrections have different accounting effects.** Editing corrects the booked amount, due date or note. Deleting and undoing void an erroneous entry and restate the affected totals. Reversing posts an equal and opposite adjustment on the correction day. Earlier statements retain the original booking. All four operations retain an audit record.

New payments must fit the customer’s open balance. Payments settle credit in booking order, including partial settlement. Correcting a credit below the payments already allocated to the account requires correcting the affected payment first. Outstanding credit sums positive customer balances. A statement’s closing balance includes any historical advances brought over from the original ledger.

## Install and work offline

1. Open the shop online over HTTPS or localhost. In **Device outbox**, choose a private device passphrase of at least 10 characters and **Enable offline access**. Wait for the app-shell readiness message. Use the browser’s install command or **Install application** when the browser offers it.
2. During an outage, open the same shop address and unlock **Device outbox**. Return to **Counter Companion** to speak or type credits and payments. You can also use **New entry** and **Add customer** on the device screen. The counter labels a locally saved transaction as waiting. Its compact shop totals show the last confirmed snapshot. An individual device balance includes queued changes up to the first conflict.
3. Reconnect with the app open and the outbox unlocked. The app syncs in order. After session expiry, sign in and unlock again. A conflict pauses the queue. Open **Review conflict**, compare the original request with the posted ledger, and approve a replacement or record why it has already been handled.
4. Use **Export encrypted outbox** before changing browser profiles, clearing site data or replacing a device. Recover it in an empty browser profile signed into the same shop using the original passphrase. The server backup covers posted records. Pending work and its passphrase live on the device.

The service worker caches the public application files. Encrypted IndexedDB holds the device snapshot, pending operations and decisions. The browser controls installation and storage retention. Private browsing, storage eviction or a lost passphrase can prevent device recovery. Keep encrypted exports until outstanding work is acknowledged.

App-shell updates show an **Update ready** notice rather than automatically reloading an active counter. Finish or cancel typed input, reviews and open forms before choosing **Reload app**. Saved outbox records remain encrypted across reloads.

The counter’s command parser runs locally. Speech recognition availability during an outage depends on the installed browser and language service. Typing works with the unlocked outbox. Full account history, period reports, stock operations and reminder preparation or delivery use the shop server.

An entry moves from **Saved locally · waiting to sync** to **Server confirmed** after the shop returns the matching receipt. **Conflict · review required** retains the original in the outbox for reconciliation. With the outbox locked, an online submission retains an opaque receipt reference on this browser. A lost reply opens **Check receipt**. While the original request remains in the tab, **Retry same request** sends its original ID and payload. Use the encrypted outbox for durable offline entry and replay after closing the browser.

## Read financial answers

The business assistant interprets supported questions locally and calculates answers from SQLite. Each answer includes its IST dates and evidence. Unsupported questions ask for clarification. Possible duplicate flags compare the customer, type, amount and a 120-second interval. Large-entry flags compare the amount with three times the median of the preceding five entries of that type in the selected scope. Neither rule changes the books.

Stock movements and customer receivables have separate journals. Paid purchases add a quantity and an actual unit cost. Cash sales consume the oldest available lots. Opening stock can carry an unknown cost. Trading profit equals recorded cash sales less FIFO cost of goods sold, write-offs and expenses. An uncosted outgoing movement makes the period’s result unavailable. Net recorded cash flow combines signed customer collections and cash sales, then subtracts paid purchases and expenses. Credit issued without linked merchandise has no attributed product margin.

## Use the reviewed voice assistant in management

Select Hindi for Hindi or Hinglish, Punjabi for Punjabi or Roman Punjabi, Marathi for Marathi or Roman Marathi, and Tamil for Tamil or Tanglish. Example buttons fill the text field. Both input methods go through the same parser and confirmation flow.

| Command | Result before any money is posted |
|---|---|
| `Sharma ji ke 340.50 likh, Holi tak` | Review a credit for ₹340.50 and the suggested festival date. |
| `शर्मा जी ने १०० दिए` | Review a ₹100 payment. A cross-script customer match asks for selection. |
| `ਗੁਰਪ੍ਰੀਤ ਪਾਜੀ ਦਾ 500 ਲਿਖ ਦੋ` | Review a ₹500 credit. |
| `Patil kaka kadun 200 aale` | Review a ₹200 payment. |
| `ரவிக்கு 340 எழுது, 5 நாளில்` | Review a ₹340 credit due in five days. |
| `Rani 50` | Choose credit or payment. |
| `Rani ke 100 or 200 likh` | Enter the intended amount. |
| `Meena didi ko yaad dila de` | Preview a reminder in the customer’s language. |
| `aaj kitna baaki hai?` | Hear the shop’s outstanding balance. |
| `galat ho gaya, hata de` | Review the specific last active entry before undoing it. |

The assistant accepts digits in four scripts, number words, common fractions, ISO dates, Indian day/month/year dates, relative dates and a bounded festival calendar. Dates outside the calendar prompt for an exact date. Regional festival dates can be changed during review. Drafts expire after five minutes. A ledger change during final review requires a fresh review.

Microphone recognition needs a supporting browser, permission, and localhost or HTTPS. The browser’s speech service may send audio to its provider. Bahi keeps no raw audio. Blocked microphones, missing voices and recognition errors leave the text workflow available. Intent routing and fallback understanding are local and deterministic. The optional Anthropic integration applies to the management voice assistant’s unrecognized command text and to non-financial conversational polish. Counter Companion always keeps financial parsing and ledger calculations deterministic and server-authoritative.

## Test and maintain

```sh
npm ci
npm test
```

The only direct development dependency is jsdom. Tests use temporary ledgers and local HTTP servers. The suite covers migration and rollback, balancing in paise, duplicate requests, corrections, reporting dates, all routes, authorization, reminder scheduling, multilingual commands and interface workflows. External provider responses and browser speech/canvas interfaces have test doubles. Physical microphones, real provider delivery and visual layout on devices need separate acceptance checks.

| Code | Responsibility |
|---|---|
| `server.js`, `lib/access.js`, `lib/validate.js` | HTTP, authentication, origin checks, configuration, input validation and safe errors |
| `lib/store.js`, `lib/backup.js`, `maintenance.js` | SQLite transactions, migration, immutable correction events, request receipts and recovery |
| `lib/analytics.js` | FIFO allocation, dashboard metrics, accounting periods, statements and CSV |
| `lib/sync.js`, `public/vault.js`, `public/device.js`, `public/sw.js` | Shop-scoped replay, encrypted device storage, conflict reconciliation and offline app shell |
| `lib/insights.js`, `lib/commerce.js` | Ledger-backed answers, product and cost-lot history, trading result and cash flow |
| `public/companion.js`, `public/conversation.js`, `public/intelligence.js`, `public/counter-copy.js` | Counter interface, intent routing, session-scoped language handling, conversation memory, review and localized replies |
| `public/counter-speech.js`, `lib/counter.js` | Foreground speech lifecycle, verified receipts and ledger-derived briefings |
| `public/parser.js`, `public/matching.js` | Shared browser and Node rules for numbers, dates, intent and account matching |
| `fleet.js`, `lib/recovery.js` | Isolated shop processes, scheduled backup worker and disposable restore verification |
| `lib/parser.js`, `lib/engine.js`, `lib/phrases.js` | Compatible server parser entry point and the management assistant’s server-owned drafts and replies |
| `lib/reminders.js`, `lib/integrations.js` | Durable send claims, scheduled reminders and optional provider adapters |
| `public/` | Dashboard, customer and report screens, browser speech, local preferences and PDF generation |

## Operating scope

Each shop process has its own password, private data directory and sessions. A managed fleet uses distinct HTTPS hostnames, fenced database identities and shop-specific signed backups. Staff share the shop credential. Financial audit events record changes and reasons. SQLite and server JSON archives contain readable financial data. Use private encrypted storage and keep an off-device backup.

Speech rules and transliteration cover common shop commands. Recognition in a noisy shop depends on the browser and microphone. Native-speaker review is still appropriate before a regional rollout. The main ledger labels and spoken flows support the four languages. Administrative guidance is primarily in English.

PDF pages use browser-shaped text rendered into images to preserve Indic scripts across PDF readers. CSV contains the selectable, machine-readable statement. WhatsApp provider acceptance and a customer reading the message are separate events. The app records API attempts and acceptance. Manual WhatsApp delivery and read receipts are outside its visibility.

Deployment, Docker, environment variables, database format and disaster recovery are documented in [Operations](OPERATIONS.md). Request formats, concurrency and compatibility changes are documented in [the API reference](API.md). A safe practice workflow is in [the demo guide](DEMO_SCRIPT.md).

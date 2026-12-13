# HTTP API

The base path is `/api`. Use UTF-8 JSON objects and `Content-Type: application/json` for POST. Normal responses include `ok`. A backup is the archive itself. CSV is served as an attachment. HTTP errors include `{"ok":false,"error":"…"}`. General request bodies are limited to 16 KiB, login to 4 KiB and restore to 64 MiB.

## Access

| Method and path | Input and result |
|---|---|
| `GET /health` | Public database availability check. Returns `{"ok":true}` on success. |
| `GET /session` | Returns `authenticated` and `protected`. |
| `POST /login` | `{"password":"…"}`. Sets an HttpOnly, SameSite=Strict session cookie. HTTPS deployments set Secure. |
| `POST /logout` | `{}`. Revokes the current session and expires the cookie. |

All other routes require the active shop session when a password is configured. Browser writes must be same-origin. Native clients retain the session cookie after login. A loopback-only installation can operate without a password.

## Ledger

| Method and path | Input and result |
|---|---|
| `GET /state` | Returns `state` and `config`. State includes customer positions, positive outstanding total, owing and overdue counts, today/month collections, a seven-day trend, recent active entries, IST date and revision. Config includes shop ID, restore generation and backup status. Poll using `revision`, `day` and `epoch` from a previous response. An exact match returns `unchanged:true` and current config. |
| `GET /customers` | Customer list with balances and due status. |
| `GET /customer?id=ID` | Contact, remaining open credit by entry, computed position and transaction history. Add `history=0` when loading the paged history separately. |
| `POST /customer` | Create with `name` and optional `lang`, `phone`, `consent`. Supply `id` to update fields. Optional `expectedRevision` guards an edit. Optional `requestId` makes a retry idempotent. Returns `customer` and `state`. |
| `GET /transactions` | Newest first. Optional `customerId`. Supply `page` or `pageSize` to get `entries`, `page`, `pages`, `total`. Paged queries accept `search` for name/note, `type=udhaar\|payment` and `status=active\|void`. Default page size 20, maximum 100. An unpaged request returns all matching customer entries for compatibility. |
| `POST /transactions` | Requires `requestId`, `customerId`, `type` and `amount`. Optional `due` and `transcript`. Returns `entry` and `state`. |
| `POST /transaction` | Requires `id`, current entry `version`, `action` and `reason`. Actions are `edit`, `delete` and `reverse`. Edit accepts `amount`, `due` and `transcript`. Returns the updated entry and state. |
| `GET /audit?id=ID` | Ordered audit events with `action`, `ts`, `before`, `after` and `reason`. |

Use stable random request IDs for writes and reuse the same ID and payload after a connection failure. Reusing an ID for different input returns 409. A stale edit version or review also returns 409. Read the current state before trying that change again.

Online customer and transaction forms also submit the `shopId` and `epoch` captured when the form opened. Clients may supply this pair to fence a submission against a restore or shop change.

Amounts are positive decimal rupees, as numbers or strings, with up to ten whole digits and two fractional digits. Credit type is `udhaar`, payment type is `payment`. A due date belongs to a credit and uses `YYYY-MM-DD`. An empty due date is represented as `null`. Entries use server booking time. Names are limited to 120 characters, entry notes to 500 and correction reasons to 200. Supported language codes are `hi`, `pa`, `mr` and `ta`.

```json
{
  "requestId": "05cab0ff-4555-4900-b612-7175cb80d9b4",
  "customerId": "CUSTOMER_ID",
  "type": "udhaar",
  "amount": "240.50",
  "due": "2027-01-15",
  "transcript": "Invoice 184"
}
```

## Voice commands

The `/command` route serves the reviewed voice assistant at `/#voice`. Counter Companion interprets its turn on the device. Its writes use `/sync`, with the same shop authentication, SQLite validation, audit history and idempotency as other device entries.

Send `POST /command` with `text` of up to 500 characters, an optional `lang`, and the previous response’s `pending` object for a follow-up. A response includes `intent`, `heard`, localized `say` and `state`. A ledger mutation requires a final server-issued review token.

1. Send `{"text":"Rani 50","lang":"hi"}`. The response asks for `type`.
2. Send `credit` or `payment` as the next `text`, passing the returned `pending` unchanged.
3. For `missing: "customer"`, display `choices` and send the chosen customer ID. For credit the user can explicitly choose `new`. An amount, name or exact date may also be requested.
4. For `missing: "confirm"`, display `review` with name, type, amount, due date, new-customer and duplicate indicators. Send `confirm` only after approval. A credit review also accepts `change-date`. A date question accepts `none`.
5. The resulting `entry` identifies the committed transaction. Retrying the same confirmed token returns the existing receipt. Use `cancel` to discard an active draft.

A spoken affirmative in each supported language is accepted. Drafts are server-owned, expire after five minutes and are lost on restart. Saved receipts survive a restart. Balance and summary queries return immediately. A reminder command prepares a message for review.

### Conversational polish

`POST /conversation` accepts `{"text":"Hello Bahi, how are you?","lang":"en"}` with text up to 500 characters. The server reclassifies the turn and accepts only non-financial conversational intents. A command that contains a payment, credit, balance or report intent returns 400 and never reaches the optional provider.

The response is `{"ok":true,"provider":"local|anthropic","reply":string|null}`. With no `ANTHROPIC_API_KEY`, `reply` is `null` and the client must use its deterministic localized fallback. A provider failure also returns `provider:"local"` and a null reply. The request contains no ledger rows, balance data, customer IDs or credentials. Provider output is display text only and cannot create or confirm a transaction.

## Counter Companion

| Method and path | Result |
|---|---|
| `GET /counter/brief` | Authenticated snapshot with `shopId`, `epoch`, `day`, `revision`, `yesterday`, `closing`, `credit`, `collections` and `due`. Due rows contain customer ID, name and the unpaid amount due today. Closing sums positive balances at yesterday’s IST close. Daily totals include signed reversals. |
| `GET /counter/receipt?shopId=SHOP&epoch=GENERATION&id=REQUEST` | Authenticated lookup by request ID. Returns the scope, `acknowledgedId`, `found` and `entry`. A found result contains the original entry ID, customer ID, type, amount, void flag and version. An unknown request in the current shop returns `found:false` and `entry:null`. A foreign shop returns 403 and a stale generation returns 409. |

Account history and account-specific collections use `/report` with `customerId` and the selected IST period. Extended business questions use `/insights`. For `/report`, `/insights` and `/remind`, the optional pair `shopId` and `epoch` fences a read against the shop and restore generation where its conversation started. A reminder preview requires a separate operator action for delivery.

## Device synchronization

`POST /sync` accepts one approved operation in its originating `shopId` and `epoch` from `GET /state`. Persist the operation durably before sending. Use a new random operation ID per approval and send the same ID, body and booking timestamp on transport retries.

```json
{
  "shopId": "SHOP_ID",
  "epoch": "GENERATION_ID",
  "operation": {
    "id": "DEVICE_REQUEST_ID",
    "kind": "entry",
    "customerId": "CUSTOMER_ID",
    "customerName": "Reviewed customer name",
    "recordedAt": 1796947200000,
    "data": {"type": "payment", "amount": "125.50", "due": null, "transcript": ""}
  }
}
```

| Kind | Checked inputs |
|---|---|
| `create` | Client-generated customer ID and `data` with name, language, phone and consent. A similar existing customer requires explicit reconciliation. A reviewed separate contact can include `separate:true`. |
| `contact` | Customer ID, updated fields and `operation.before` containing the reviewed `[name,phone,lang,consent]`. |
| `entry` | Customer ID and reviewed name, credit/payment fields and the device’s booking time in Unix milliseconds. An offline payment must fit the historical and current balances. |
| `undo` | Requires `counterMode:"reviewed"`, the same customer ID and name, and `data` containing the target type, numeric amount and current version. Supply the exact `entryId` or the original `sourceId` request receipt. When both are supplied they must identify the same entry. Undo voids the pinned entry and appends an audit event. |

A counter entry carries `counterMode:"fast"` or `"reviewed"`. In fast mode SQLite rechecks that the exact name identifies one account and that no active same-type, same-amount entry exists for that customer within 120 seconds of the booking time. Reviewed new credit may include `data.newCustomer={"lang":"hi"}` with a client-generated customer ID. Customer creation, credit, audit and receipt commit together. A reviewed payment with `data.settle:true` must equal the current full balance. Browser recognition confidence and operator confirmation belong to the client. Access to these routes grants the authenticated shop operator ledger-writing authority.

The response includes the submitted `acknowledgedId`, corresponding saved `result`, current `state` and `config`. Creating the record and its receipt is atomic. Check the matching operation ID, shop, epoch and resulting record ID before removing the pending entry. A 401 requires sign-in. A foreign shop is rejected with 403. Stale generations, mismatched contacts, duplicate IDs with different payloads and conflicting payments require review. The device queue retains the original operation and decision history.

## Business questions

Send `POST /insights` with `question` (up to 300 characters), an optional selected `customerId` and an optional positive `page`. Supported intents cover outstanding credit, net collections, overdue accounts, activity, summaries and unusual transactions. For example, `{"question":"Monthly summary"}` returns credit, net collections and change in receivables through today in IST.

An answer includes `intent`, `from`, `to`, `revision`, metrics with units, a calculation formula and up to 40 supporting rows per page. Each row has a source reference. Ambiguous scopes or unsupported questions return `clarify`. The route reads the shop’s recorded data and has no financial write capability.

## Merchandise and cash

| Method and path | Input and result |
|---|---|
| `GET /business` | Lists products, units, quantities and low-stock flags, with the cash-flow and FIFO trading report. Accepts `period=day\|week\|month\|all` and an optional ISO `date`. Report evidence includes business events and signed customer collection rows. |
| `POST /business/preview` | Send `{"data":{...}}`. Returns normalized data, stock/cash/cost impact, product `version` (possibly null) and current `shopId` and `epoch`. |
| `POST /business` | Send the reviewed `data`, `version`, `shopId`, `epoch`, a stable `requestId` and `confirm:true`. Returns the committed event, or 409 when another movement or restore invalidated the review. |

Each `data` object has a `kind`. `product` and `edit` use `productId`, `name`, `sku`, `unit` and whole-number `threshold`. The stock unit is fixed after creation. `in`, `purchase`, `out` and `sale` use a product ID, a positive whole `quantity` and an optional `note`. Stock-in accepts a nullable actual `unitCost`. A paid purchase requires an actual unit cost. A cash sale requires a `unitPrice`. A paid `expense` uses a positive `amount` and a description in `note`.

The mobile shop screen requests `page` and `collectionPage` on `GET /business`. Each selects up to 25 evidence rows. The newest business events appear first. `eventPage` and `paymentPage` describe the current and maximum pages. All totals cover the entire selected period.

For example, preview `{"data":{"kind":"expense","amount":"60.50","note":"Delivery charge"}}`, show its cash impact, and submit the returned fields after approval. Unknown FIFO cost gives `profit:null` and identifies the relevant outgoing movements in `missingCost`.

## Reminders, reporting and maintenance

| Method and path | Input and result |
|---|---|
| `GET /reminders` | Returns `due` accounts and today’s durable API `deliveries`. |
| `POST /remind` | `{"id":"CUSTOMER_ID"}`. Prepares `reminder` with localized text, balance and a WhatsApp link. Requires outstanding credit. |
| `POST /reminders/send` | Same body. Sends via configured WhatsApp credentials after checking consent, phone, balance and the daily claim. Inspect `delivery.sent`, `status` and `note`. |
| `GET /report` | `period=day\|week\|month\|all`, optional `date=YYYY-MM-DD` and `customerId`. Defaults to month through today. Returns opening, credit, payment, closing, count and dated statement rows. A reversal row has a signed amount and `reversal: true`. |
| `GET /report.csv` | Same parameters. Returns a UTF-8 CSV with opening/closing balances, transaction dates, due dates and running balances. Text fields are guarded against spreadsheet formula interpretation. |
| `POST /settings` | Patch `shop`, `lang` or boolean `autoRemind`. Optional `expectedRevision`. Returns config and state. |
| `GET /backup` | Downloads a v3 JSON archive with the ledger, audit trail, request receipts, delivery claims, stock/expense journal and shop ID. A managed shop includes a signature. Service credentials stay on the server. |
| `POST /restore` | Requires `backup` containing the archive object, the current ledger `revision` and `confirm: "RESTORE"`. Returns the private recovery filename, config and state. |
| `POST /demo/seed`, `POST /demo/reset` | `{}`. Available only in the separate demo workspace. |

PDF download is generated locally from the selected report response. The browser uses its font engine for Indic text. The server receives no PDF contents.

## Compatibility and errors

The original state, command, customer, remind, health and demo paths remain available. Clients that previously posted a voice command in one step must now handle clarification and confirmation. A reminder preview requires a separate explicit send action. Demo operations require demo mode. Public health responses omit shop metadata.

Typical status codes are 400 for malformed JSON, 401 for an expired or missing sign-in, 403 for disallowed origin or demo access, 404 for a missing resource, 409 for a stale version, duplicate operation or balance conflict, 413 for an oversized request, 415 for unsupported content type, 422 for invalid business data and 429 for a rate limit. Unexpected server errors return a generic message. Optional provider unavailability can return 503.

## Web counter client

The browser uses the `/api` prefix on the current shop origin. Protected shops authenticate with `POST /api/login` and an HttpOnly session cookie. Each browser profile has its own encrypted device queue. Server authentication, shop binding and restore generations apply to every request.

| Counter interaction | API |
|---|---|
| Open, search customers, read balances and reconnect | `GET /api/session`, `GET /api/state`, `GET /api/counter/brief` |
| Review and record credit, payment, customer details or pinned undo | `POST /api/sync` with the original UUID, booking time, `shopId` and `epoch`. Only a checked receipt completes a queued write. |
| Review a conflict | `GET /api/state` for the posted ledger. A reviewed replacement receives a new UUID. The original operation and decision stay in encrypted device history. |
| Account history, receipt and reminder preview | `GET /api/report`, `GET /api/counter/receipt`, `POST /api/remind` |
| Ask “Aaj kitni bikri hui?” | `POST /api/insights` with `question`, `shopId` and `epoch`. The `sales` intent returns recorded merchandise cash sales for today or yesterday, with the sale event IDs, quantities, prices, IST date and ledger revision. Collections remain a separate metric. |

Spoken nicknames and recognition settings belong to the device. The browser handles microphone input, speech synthesis and encrypted document selection. Calendar follow-ups download a local `.ics` file for review and import. The shop HTTP contract accepts financial operations and report requests as JSON.

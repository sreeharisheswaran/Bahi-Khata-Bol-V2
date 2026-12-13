# Six-minute final pitch

Presenter notes, not a claim of market validation. Rehearse on the presentation machine and finish at six minutes. The first round uses the separate two-minute script in `DEMO_SCRIPT.md`.

## 0:00–0:40 — A concrete problem

“Picture a shopkeeper serving a queue of customers while keeping track of who bought on credit and who paid something back. A conventional form asks the operator to stop, choose a customer, choose a transaction type and enter an amount. A handwritten note can be easy to make and hard to reconcile later.

“Our target is the Indian small shopkeeper who would rather say a familiar sentence than work through an accounting interface. This is our product hypothesis. We are not presenting invented interviews, user counts or traction.”

## 0:40–1:10 — The product

“Bahi-Khata Bol is a voice-first ledger with a full text fallback. The interface guides the operator through the customer, amount, review and verified result. It supports application commands and guidance in English, Hindi, Hinglish, Punjabi, Marathi and Tamil.

“Speech recognition is a browser capability, so actual microphone and language support vary. The same text commands keep the business workflow usable when speech fails.”

## 1:10–2:50 — Show the working product

Use the practice shop. Keep the counter open throughout; do not tour every dashboard.

1. Say `Sharma ji ke naam 500 rupaye udhaar likh do.` Point to the review, then confirm. Show the verified receipt.
2. Say `Unhone 200 rupaye de diye.` Correct the pending review with `Actually 250 diye the.` Confirm once. Explain that ₹200 was never posted.
3. Ask `Ab Sharma ji ka kitna balance hai?` With a fresh seed, show ₹710. The arithmetic is ₹460 + ₹500 − ₹250.
4. Ask `Kaunsa stock jaldi khatam hone wala hai?` Open Ledger evidence. This is a computed answer from actual product quantities and thresholds.
5. If already rehearsed, briefly show an encrypted queued entry becoming server confirmed after reconnection. Otherwise show a second-language example without submitting another financial entry.

If recognition fails, type the same sentence immediately and explain the fallback. Do not keep retrying a live microphone for the panel. If a receipt is uncertain, check it; do not enter a replacement amount blindly.

## 2:50–4:00 — Technical depth

“A recognized sentence is input, not proof that money moved. Deterministic rules identify the financial intent, match the customer and construct a draft. Similar names, uncertain transcripts and ambiguous amounts require clarification or review.

“An approved operation carries a stable request ID, a shop identity and a restore generation. The server validates it and commits it to SQLite. Accounting uses integer paise, and payments allocate against the oldest open credit. Repeating the same request returns the existing receipt rather than posting twice. Corrections retain audit events; undo targets a specific versioned entry.

“Offline work is encrypted in IndexedDB with a device passphrase. Locally queued and server-confirmed are different states. Synchronization retains an original operation until a matching acknowledgement returns. A conflict pauses replay for explicit reconciliation.

“An optional language provider can improve conversational responses. It does not receive the ability to book transactions.”

## 4:00–4:45 — Competitive edge and adoption hypothesis

“The demonstrable combination is voice-native follow-ups, regional-language guidance, reviewable financial actions, traceable business answers and encrypted offline replay in a lightweight web app. We do not claim that other products lack every one of these features.

“Our adoption hypothesis is that familiar language, one-screen entry and a working text fallback reduce the learning burden. It needs field validation: task completion, incorrect-account selections, recognition failures, repeat usage and support effort with real shopkeepers. No retention or willingness-to-pay result has been measured here.”

## 4:45–5:40 — Risks and what is still unproven

“Noisy counters, accents and unsupported speech languages remain risks. We keep text entry available, show what was understood and make uncertain financial commands reviewable. We do not claim universal speech recognition or a proprietary speech model.

“Offline durability depends on browser storage and retaining the device passphrase. Posted SQLite records and exported backups require private disk storage; the device outbox's encryption does not encrypt every server backup. Recovery needs separate outbox exports and server backups.

“Messaging requires provider credentials, customer consent and appropriate templates. A calendar download is not a sent or automatically scheduled WhatsApp message. A single-shop installation uses a shared shop credential, not a complete staff-role system.

“Automated and browser checks exercise the working system. They do not replace a physical microphone rehearsal, provider testing or production operational review.”

## 5:40–6:00 — Close

“We made the accounting boundary conservative and the counter interaction conversational. The next step is a small, consent-based field pilot to measure whether the workflow actually saves effort and where recognition or reconciliation needs improvement. Today's demonstration is a working ledger, with actual receipts and explicit failure states.”

## Equal-weight judging criteria

| Criterion | Concise explanation and evidence |
|---|---|
| Problem and market opportunity — 25% | A specific counter task and intended user. Distinguish that hypothesis from market validation; propose a measured field pilot rather than inventing market statistics. |
| Competitive edge and adoption potential — 25% | Demonstrate natural follow-ups, application language coverage, text fallback, minimal navigation and offline replay. Discuss adoption as a testable hypothesis. |
| Technical depth and relevance — 25% | Explain deterministic financial routing, paise/FIFO, atomic SQLite writes, scoped idempotency, audited undo, encrypted outbox and verified receipts. Show supporting records. |
| Risks and challenges — 25% | Acknowledge speech variability, storage/passphrase loss, provider constraints, shared credentials and deployment limits. Show recovery behavior that exists today. |

## Architecture explanation for questions

```mermaid
flowchart LR
  A[Microphone or text] --> B[Deterministic conversation and financial parser]
  B --> C[Customer selection and review]
  C --> D[Shop-scoped operation with stable ID]
  D --> E[Online sync endpoint]
  D --> F[Encrypted IndexedDB outbox]
  F --> E
  E --> G[Validation and SQLite transaction]
  G --> H[Paise ledger, FIFO and audit history]
  H --> I[Verified receipt and computed insights]
  I --> J[Confirmed result or explicit conflict]
  B --> K[Optional non-financial conversational provider]
```

The repository implements the parser, routing, ledger, review, replay, insights and UI integration. Recognition/synthesis are browser services, SQLite is the database engine and optional providers are external. Explain that division accurately when asked what the team built.

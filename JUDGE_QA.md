# Judge Q&A preparation

| Question | Answer grounded in the implementation |
|---|---|
| Who is this for? | Indian small shopkeepers who prefer spoken, familiar-language entry at the counter. That is the intended user, not a claim of validated demand. |
| What evidence shows demand? | No interviews, customer counts, adoption or traction are claimed. Propose a consent-based pilot measuring task completion, errors, repeat usage and support burden. |
| How are you different from existing bookkeeping products? | Demonstrate this implementation's combination of contextual voice commands, multilingual guidance, reviewed money operations, traceable answers and encrypted offline replay. Do not claim competitors lack these features without research. |
| Is everything powered by an LLM? | No. Core financial understanding and calculations are deterministic. An optional provider can help conversational or interpretive responses; it cannot commit financial entries. |
| What did you implement versus integrate? | The repository implements financial routing, parser rules, matching/review, ledger operations, audit/receipts, outbox replay, insights and the interface. Browser speech APIs, SQLite and optional providers are integrated services. Do not invent model-training or authorship claims. |
| Can AI invent a balance? | Displayed financial balances and insight metrics derive from stored records. The interface requires verified receipts for posting success. Unsupported financial questions ask for clarification. |
| Does it recognize every Indian language/accent? | No. Application commands/guidance cover six language choices. Actual recognition depends on browser, language service, device, accent and noise. Native-speaker and hardware testing remain necessary. |
| What if the microphone is blocked? | The app explains the failure and retains text input. Unsupported browsers/languages and speech-service failures also leave the same deterministic typed workflow available. |
| What if recognition confidence is poor? | Low or unreported confidence takes the review path. Competing plausible transcripts require clarification. Confidence is a browser signal, not a calibrated accuracy guarantee. |
| Could a duplicate speech event record twice? | Recognition sessions suppress duplicate finals. Stable request IDs and SQLite receipts additionally protect transport retries. Reviewed repeated real-world entries can still be intentional; recent matches are shown for review. |
| What happens if two customers sound alike? | The app asks for account selection instead of silently choosing. Pronouns need a current, unambiguous account reference, which expires and resets across scope changes. |
| How are payments allocated? | Money is represented in integer paise. Payments settle open credit in booking order. The server rejects new payments that exceed the applicable balance, including delayed offline conflicts. |
| Can a draft correction alter an earlier posting? | No. A narrative correction updates an unsaved draft. Recorded corrections use ledger actions with version checks and audit history; undo targets the exact entry. |
| What if connectivity fails after the server saved an entry? | Keep and retry the same operation ID or check its receipt. Do not submit a replacement with a new ID blindly. Acknowledgement must match the operation before the UI calls it confirmed. |
| Is offline voice guaranteed? | No. Offline bookkeeping works through the unlocked encrypted outbox and text. Browser speech recognition may need its online service. |
| What happens when offline work conflicts? | Replay pauses. The original operation stays available for explicit reconciliation against the server ledger. Restore generations prevent replaying a stale shop snapshot blindly. |
| Is all data encrypted at rest? | The device outbox is encrypted. SQLite files and JSON server backups are readable to someone with disk access, so private/encrypted disk storage and protected backups are an operating requirement. |
| What if a device or passphrase is lost? | Posted work can be recovered from a server backup. Unsent device work needs an encrypted outbox export and its original passphrase. No passphrase-reset recovery is claimed. |
| Is the reported profit complete? | Only recorded merchandise sales, known FIFO costs, stock losses and expenses are included. Missing costs make the trading result unavailable. Customer credit without linked merchandise is not a product-margin calculation. |
| Are business insights predictions? | The current insights are historical calculations and deterministic signals from recorded data, with dates, formulas and evidence. No validated predictive model is claimed. |
| Did the reminder get delivered? | Preparing a preview/calendar file is different from delivery. Provider acceptance, actual delivery and a customer reading it are different states. The project does not implement a delivery-receipt webhook. |
| Will this scale to many shops? | The project includes isolated shop processes and scoped databases. The demonstrated unit is one shop per process/database. Large-scale capacity has not been load-tested and should not be claimed. |
| Is it production-certified fintech? | No certification or regulatory approval is claimed. It records bookkeeping events; it is not a payment-transfer service. Security and operational review are still necessary for deployment. |
| What is the next milestone? | Rehearse on target hardware, run a small field pilot, measure errors/usability and review backup/recovery, staff access and deployment operations before broader adoption. |
| Are the demo customers real? | No. The submission contains a synthetic scenario and source seed logic. It excludes development customer ledgers, credentials, logs and personal backups. |

## If something fails during judging

- **Recognition fails:** say “This browser's speech service did not complete that turn; I can use the same words in text.” Type once, inspect the review, confirm and show the receipt.
- **Multiple possible amounts:** explain that the app intentionally asks for clarification. Use the correct amount; do not dismiss the uncertainty as a successful entry.
- **Receipt is uncertain:** use Check receipt / Retry same request. Do not improvise a new financial request ID or claim a success that has not been confirmed.
- **Provider account is not configured:** show local calculations, previews and calendar preparation. Do not claim that a WhatsApp message was sent.
- **Docker engine is unavailable:** show the actual validation report. Run the Node app; do not describe an unexecuted container test as passed.

Before speaking, check the latest `READINESS_REPORT.md`; use its actual counts and limits rather than memorized earlier test totals.

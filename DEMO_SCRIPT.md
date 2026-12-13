# Trying the shop workflow

Start an isolated, prefilled practice shop from the project directory.

```powershell
npm.cmd run demo
```

On macOS or Linux use `npm run demo`. Open **http://127.0.0.1:3001**. A fresh practice ledger is populated automatically. To replay from the beginning, choose **Business dashboard → Settings → Load demo shop** and confirm. Demo records live under `DATA_DIR/demo`. Return to **Home** from the navigation.

## First round: exactly two minutes

Before the timer, choose **Hinglish** and check **Preferences → Review every financial entry**. Fresh practice profiles enable review by default; existing preferences are preserved. Read Sharma ji's starting balance. A freshly seeded practice shop starts at ₹460, so the sequence below ends at ₹710. An already-used practice shop may have a different starting balance; the net change is +₹250. Never reset the normal shop to prepare a demonstration.

| Time | Action | What to explain |
|---|---|---|
| 0:00–0:10 | Open the counter. Point to the microphone and text field. | “This is for shopkeepers who prefer speaking at the counter to completing accounting forms.” |
| 0:10–0:35 | Say **“Sharma ji ke naam 500 rupaye udhaar likh do.”** Check the customer and amount, then Confirm. | A review is an unsaved draft. Point to **Server confirmed** after saving. |
| 0:35–1:05 | Say **“Unhone 200 rupaye de diye.”** Before confirming, say **“Actually 250 diye the.”** Check ₹250 and Confirm once. | The active customer is retained. The ₹200 draft was never posted. |
| 1:05–1:20 | Ask **“Ab Sharma ji ka kitna balance hai?”** Point to the balance and account-in-focus card. | With a fresh seed: ₹460 + ₹500 − ₹250 = ₹710. |
| 1:20–1:40 | Ask **“Kaunsa stock jaldi khatam hone wala hai?”** Open Ledger evidence. | The answer uses actual inventory quantities and reorder thresholds. |
| 1:40–1:50 | Switch language and tap the localized example. Leave it unsubmitted. | Application language support and text fallback remain useful when a browser cannot recognize that language. |
| 1:50–2:00 | Close on the counter; do not navigate through more screens. | “Money stays server-authoritative. Uncertain speech needs review; offline entries wait for verified sync.” |

If recognition fails, immediately type the same sentence instead of attempting several microphone retries. Keep this sequence on the counter: setup, preferences, backups and dashboard navigation belong before the timer or in Q&A. Voice playback can be switched off before presenting if it overlaps the presenter.

Optional Q&A: after explicitly looking up Sharma ji again, say **“Kal unko payment reminder bhejna.”** Show **Download calendar reminder**. This prepares a file for review/import; it does not send or schedule a provider message. The extra account lookup is necessary because a shop-wide intelligence question clears customer context.

## Optional offline extension: 30–40 seconds

Prepare encrypted **Device outbox** access before the timed presentation and verify that its app shell is ready. Keep the passphrase private. In the practice browser, open Developer Tools and prepare the Network Offline control. Disconnecting Wi-Fi alone does not disconnect a server running on localhost.

1. Set the practice tab's Network condition to **Offline**. Return to the counter and type `Sharma ji ke naam 10 likh`, review and confirm.
2. Show **Saved locally · waiting to sync**. It is not a server-confirmed posting. The account's device balance can include this queued change; shop totals remain the last confirmed snapshot.
3. Restore the Network condition to **No throttling / Online**. Keep the outbox unlocked. Wait for the same message to become **Server confirmed** and verify the balance once. Repeated reconnects must not create another entry.

If a conflict appears, show the original request in **Device outbox → Review conflict**. Do not silently clear or bypass it. For a 2-minute slot, use the multilingual example as the differentiator and rehearse the offline sequence for questions.

## Judging points and honest boundaries

| Criterion | Demonstrable evidence |
|---|---|
| Problem and market opportunity | A concrete counter workflow for shopkeepers; no invented interview, traction or market-size claims. |
| Competitive edge and adoption | Spoken follow-ups, six conversation languages, text fallback, a lightweight installable web app and encrypted offline work. |
| Technical depth and relevance | Integer paise, FIFO allocation, SQLite transactions, immutable audit events, scoped operation IDs, receipts and encrypted IndexedDB replay. |
| Risks and challenges | Recognition quality/noise, browser speech-service dependence, private device/passphrase recovery, optional messaging consent and credentials, and explicit reconciliation after restore. |

The implementation can demonstrate its own routing, review, ledger, sync and interface. Browser speech recognition/synthesis and optional provider APIs are external services. Do not claim a proprietary speech model, certification, production traction or guaranteed recognition accuracy.

## Longer rehearsal

1. Choose **Preferences → Review every financial entry** for this exercise. Tap the mic or type `Sharma ji ka hisaab bata`.
2. Say `Sharma ji ke 340.50 likh, 5 din mein`. Check the name, amount and date. Confirm and read the server-confirmed receipt.
3. Say `Aur 100 diye usne`. Before confirming, say `Actually 90`. Confirm and ask `Uska hisaab bata`. Compare the remaining balance with the customer statement. Use **Undo this entry** on the payment reply to inspect its pinned review.
4. Switch the voice language to Punjabi and enter `Gurpreet paaji nu yaad karwa de`. Open the preview and read it aloud. The WhatsApp link opens a prepared message.
5. Enter `Sharma ji 50` and select the transaction type. Cancel the review and verify the balance.
6. Open a transaction, edit it with a reason, then reopen its audit history. Open **Ledger statement** on the customer and download the CSV or PDF.
7. In Settings download a backup. The restore dialog displays the customer and transaction counts before applying an archive.
8. Ask **Business assistant** for a monthly summary. Compare its signed collection rows with the report for the same dates.
9. In **Stock & expenses**, add a practice product, record a paid purchase of three units, then a cash sale of one unit. Review each preview. Compare the remaining two units, cost of the sold unit and cash flow with the shop journal.
10. On a trusted practice device, enable **Device outbox** and wait for shell readiness. Disconnect from the shop, record a credit and a partial payment, then reload and unlock the outbox. Reconnect, check both acknowledgements and compare the posted balance. Use the separate practice shop for this exercise.

Stop the practice server with Ctrl+C. Run `npm start` to open the normal shop on port 3000.

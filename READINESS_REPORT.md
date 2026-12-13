# Final hackathon readiness report

This sprint preserves the financial architecture and normal shop records. The source folder has no Git metadata, so no Git status/diff could be produced. No user configuration, existing customer ledger or personal backup was used to build the submission.

## Focused fixes and checks

- Unsupported recognition-language exceptions now give language-specific text-fallback guidance.
- Speech playback tolerates absent/unready voice enumeration. Failed playback returns to a usable state and explains that the reply remains visible.
- Added explicit coverage for unsupported browsers/languages, speech-service/network failures after final audio, low/unreported confidence, unavailable voices and failed synthesis. Existing tests cover competing alternatives, duplicate finals, navigation and microphone denial.
- Added a real fresh-demo CLI test: synthetic SQLite seed, reviewed ₹500 credit, a ₹200 draft revised to ₹250, matching server acknowledgements, retry idempotency, audit events, ₹710 final balance, real low-stock evidence, six-language fallback and persistence across restart.
- No matching, FIFO allocation, transaction validation, idempotency, audit, undo or reconciliation architecture was replaced. The established financial, HTTP, offline and recovery suites remain in place.
- Added an allowlist-based submission builder with credential-pattern checks, SHA-256 payload inventory, verified copies and refusal to overwrite an existing destination or build inside the development project.
- Kept the live demo on one counter screen. Calendar downloads and offline setup are optional extensions rather than first-round navigation requirements.

## Verification results

Preparation environment: Node.js **24.13.1** on Windows. Package engine requirements and dependency versions were not relaxed.

| Command / check | Actual result |
|---|---|
| `npm ci` | Passed: 39 packages installed, 40 audited, zero reported vulnerabilities. The sandbox attempt could not use the machine's configured npm cache/log location; the ordinary installation passed outside the sandbox. |
| `npm test` | **159 passed, 0 failed, 0 skipped**. Includes accounting, matching, FIFO, receipts/idempotency, audit/undo, offline reconciliation, backup/restore, HTTP access, voice events, UI, fresh demo startup and submission hygiene. |
| `npm run test:browser` | **Passed**, real Chrome 158.0.8127.108 on Windows. Widths 360, 390 and 1280; installability, real IndexedDB encryption, offline reload/replay, reviewed posting/undo, safe update, microphone-denied text fallback and the fresh seeded demo. |
| Seeded demo in Chrome | **Passed**: ₹460 starting balance → confirmed ₹500 credit → ₹200 draft corrected to ₹250 without posting ₹200 → confirmed ₹250 payment → ₹710 balance. Real low-stock evidence and Tamil text fallback also passed. |
| Fresh CLI startup/restart | **Passed** in an isolated temporary data directory. `server.js --demo` seeds SQLite once, validates server acknowledgements and audit events, returns the same receipt on replay and preserves the completed workflow across restart. |
| Recognition fault matrix | **Passed with simulated browser speech events**: denied/unsupported recognition, service/network errors, unsupported language, alternatives, low/missing confidence, duplicate finals and navigation. Voice enumeration and synthesis failures also passed. This is not a physical-microphone accuracy test. |
| `npm run test:docker` | **Blocked / not passed**: Docker Desktop's Linux-engine pipe was unavailable, so Compose could not start containers. Cleanup also could not contact that absent engine. |
| `docker compose config --quiet` | **Passed** using a temporary, validation-only password in the command environment. No configuration file was changed. |
| Submission hygiene | **Passed**: public allowlist, source-to-copy SHA-256 checks, secret-pattern rejection, empty example secrets, no live data/dependencies/logs, and refusal to overwrite a destination or create a package inside the project. The final ZIP is separately inventoried after creation. |

Earlier test totals in historical development notes are superseded by this readiness run. Browser recognition/synthesis and optional providers have the manual limits below.

## Financial boundary reviewed

| Boundary | Implementation / verification |
|---|---|
| Amounts | `lib/validate.js` validates decimal INR; the ledger persists integer paise. Tests cover malformed, ambiguous, signed and fractional input. |
| Customer identity | `public/matching.js`, `public/conversation.js` and `lib/sync.js` preserve explicit selection, bounded references and renamed-account checks. |
| Allocation | `lib/analytics.js` and server validation retain FIFO settlement and balance limits, including delayed payments. |
| Retries | SQLite receipts bind stable request IDs to canonical payloads. Replays return the existing result; changed-payload reuse is rejected. |
| Corrections and undo | Entry versions, exact targets and audit events remain intact. Draft correction cannot rewrite a recorded transaction. |
| Offline conflict/recovery | Encrypted outbox records remain queued until their matching acknowledgement. Conflicts pause replay and restore generations fence stale operations. |
| Success claims | `verifiedReceipt` checks financial identity/details before a posting is reported confirmed. Locally queued work remains explicitly waiting. |

No normal customer financial history was changed to perform these checks. Test ledgers, demo servers and submission copies were isolated.

## Manual rehearsal and remaining risks

Physical microphone/accent/noise recognition has not been certified. Browser language services and installed synthesis voices vary. Use text immediately when recognition fails; never claim universal multilingual speech recognition. Rehearse the actual laptop, browser, permission prompt, microphone, output volume and selected language before judging.

Real Anthropic/WhatsApp account behavior, provider delivery, browser installation prompts and recovery on every target device remain outside automated validation. No provider messages were sent for this sprint. Calendar preparation does not schedule provider delivery. SQLite/server JSON backups still require private disk storage; outbox encryption does not cover every server file. Keep the encrypted outbox passphrase and a separate server backup.

No market research, interviews, user counts, testimonials, revenue, traction, calibrated speech accuracy, load-test scale or certification are claimed. This is a tested hackathon implementation with documented operating limits.

## Submission and presentation

The clean package contains allowlisted source, lockfile, tests, Docker files, empty example configuration, the synthetic demo scenario and documentation. It excludes installed dependencies, private configuration, credentials, databases, backups, machine settings and logs. The builder does not walk the development data directory. Read `SUBMISSION_MANIFEST.json` in the package for payload hashes.

Start with `npm ci` and `npm run demo`, then open http://127.0.0.1:3001. Use `SUBMISSION.md` for platform-specific instructions, `DEMO_SCRIPT.md` for the two-minute first round, `PITCH.md` for the six-minute final, and `JUDGE_QA.md` for evidence-based answers.

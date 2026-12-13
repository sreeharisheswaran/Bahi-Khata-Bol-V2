# Web hackathon review

The project is a build-free Node.js web app with SQLite, browser modules and an installable PWA. Its strongest demonstration is multilingual voice/text bookkeeping backed by real customer balances, stock costs and verified receipts. Optional AI improves conversation; financial calculations continue to use the ledger.

## Changes

- Removed the native mobile project, its duplicate backup, Gradle cache, native tests and build instructions. The browser PWA and mobile web layout remain supported.
- Reworked the counter into a compact summary, focused microphone/input area and conversation panel. Moved the lengthy briefing below the main workflow, reduced repeated prompts and removed the duplicate voice screen from navigation. The older reviewed voice route remains available directly.
- Unified the sidebar, typography, tables, cards, forms, dialogs, empty states and light/dark colors. Added compact styling for shorter desktop screens and verified the mobile drawer.
- Made detailed briefing sections expandable and moved stock accounting explanations behind a disclosure.
- Added product/SKU search, low-stock and out-of-stock filters, and explicit stock badges. Filters survive refreshes within the current tab.
- Added a one-command practice shop: `npm run demo`. A new demo ledger is prefilled once; later starts preserve it. The normal shop ledger is separate.
- Replaced the native-only calendar follow-up with a downloadable `.ics` reminder.

## Bugs fixed

- Rapid dashboard filter changes could let an older request overwrite the selected period. Superseded responses are now discarded.
- Dashboard API errors were swallowed and left missing panels. Errors now show a retry action and loading state.
- Rapid briefing language changes could display an earlier response under the latest language. Requests now use a sequence guard.
- The briefing player had a clickable outer container around a real button. Removed the extra click handler to avoid duplicate playback toggles and keep keyboard interaction on the button.
- Sales/collection trend charts suppressed negative amounts. Reversal corrections now render below zero rather than disappearing.
- Report failures now offer an explicit retry without requiring a filter change.
- Refreshing the active counter now also refreshes the sidebar's shop information and overdue badge.

## Verification

- Initial cleanup baseline: 146 passing checks; the subsequent voice/reliability upgrade passed 153. The final readiness sprint passes **159 checks**, adding speech failure coverage, a fresh CLI demonstration and submission hygiene. See `READINESS_REPORT.md` for current results and limits.
- `npm run test:browser`: passed in Chrome 158 on Windows at **360px, 390px and 1280px**, including service-worker installability, offline reload, real IndexedDB encryption, synchronization, reviewed credit, pinned undo, denied-microphone text fallback, the exact hackathon conversation, default demo review and safe app updates.
- Visually inspected counter, dashboard, briefing and inventory; checked a 390px mobile layout, navigation and dark theme. Verified product/SKU search and the out-of-stock empty state.
- Testing used temporary databases and a separate practice shop. Existing shop records were not reset or migrated by this work.

Real microphone recognition, actual WhatsApp delivery and browser installation prompts still need a rehearsal on the presentation machine. `npm run test:docker` was attempted during the upgrade but could not run containers because Docker Desktop's Linux-engine pipe was unavailable. `docker compose config --quiet` passed using a temporary validation-only password in the command environment; no user configuration was changed.

## Voice and reliability upgrade

- The exact Hinglish sequence now resolves `Unhone`, revises `Actually 250 diye the` within the pending payment and handles `Kal unko payment reminder bhejna` as a calendar follow-up. Missing, renamed or expired account references still require clarification.
- Correction fragments without an unsaved draft cannot create an account or rewrite a recorded transaction. Negation, questions, competing amounts and unrecognized names remain outside the automatic posting path.
- Six language-specific introductions, three-step guidance and safe example buttons help a new operator start. Examples only fill the composer. New practice profiles review even clear named financial commands; saved operator preferences are preserved.
- An account-in-focus card identifies the customer behind pronouns and can be cleared. Review cards include a Change amount action.
- At 360px/390px, the microphone and composer precede summary cards. The navigation drawer contains keyboard focus, restores it on Escape and closes when its current page is selected.
- The business assistant now uses the shared speech lifecycle, releases recognition on navigation and ignores late speech. Read requests retain their originating shop identity and restore generation. Loading/errors have an actionable retry, and calculated answers retain their evidence.
- App-shell updates offer Reload app instead of discarding live work automatically. Typed commands, active reviews, open dialogs, edited forms and active synchronization block a reload until finished. Closed dialogs do not leave a stale reload block.
- No new dependencies, framework migration, predictive model, automatic provider scheduling or direct LLM financial permissions were introduced. Historical insights remain calculated from the journals and product records.

## Important implementation files

| File | Upgrade responsibility |
|---|---|
| `public/conversation.js`, `public/counter-copy.js` | Safe reference/correction grammar, future calendar intent, localized onboarding and replies |
| `public/companion.js`, `public/counter.css` | Account focus, amount editing, demo review defaults and mobile action priority |
| `public/insights.js`, `public/app.js` | Scoped read requests, speech disposal, loading/retry and accessible navigation |
| `public/device.js`, `public/components.js`, `public/index.html`, `public/style.css` | Deliberate app updates and protection of unsaved work |
| `test/companion.test.js`, `test/ui.test.js`, `acceptance/browser.cjs` | Exact conversation, six languages, safety boundaries, lifecycle, updates and three viewport widths |
| `DEMO_SCRIPT.md`, `README.md`, `ARCHITECTURE.md`, `OPERATIONS.md` | Product behavior, timed demonstration, validation and remaining deployment limits |

The folder has no Git metadata, so a Git diff or uncommitted-change report was unavailable. Changes were made directly and incrementally. `config.txt`, `.env`, Codex settings and the normal shop database were not modified by the upgrade.

## Run

Use Node.js 24.13 or later. Run `npm ci` if dependencies are missing.

```sh
npm run demo
```

Open http://127.0.0.1:3001. See [the demo walkthrough](DEMO_SCRIPT.md) for a complete presentation. Use `npm start` for the normal shop on port 3000.

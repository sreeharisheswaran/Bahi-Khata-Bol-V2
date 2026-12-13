# Bahi-Khata Bol 6.0 architecture

## Turn pipeline

1. `public/counter-speech.js` owns one tap-to-talk or foreground recognition cycle. It normalizes one final transcript, handles empty or failed recognition and passes the text to Counter Companion.
2. `public/conversation.js` removes a leading assistant name, resolves the language and classifies the turn.
3. `public/intelligence.js` returns a central route: greeting, casual conversation, general question, shop assistance, customer lookup, credit, payment, balance, daily report, customer management, clarification or unknown.
4. Only explicit conversational routes return immediately with localized text. Unknown, ambiguous and financial turns continue into `public/parser.js`, `public/matching.js` and the existing review state.
5. A displayed review becomes a versioned operation only after operator approval. The browser sends it through `/api/sync`, using the encrypted device outbox when enabled. SQLite remains authoritative.
6. A conversational reply never creates an operation and never proves that money moved. Success is reported only from a checked server receipt or an explicit queued acknowledgement state.

## Routing rules

The router checks financial reads and writes before conversational phrases. A greeting can therefore never turn into a request for customer, amount and action. Unknown text is not forced into a financial clarification; it falls through to the proven parser and its existing field-level prompts.

`public/intelligence.js` also owns the deterministic reply table for English, Hinglish, Hindi, Punjabi, Marathi and Tamil. This is the fallback when no provider is configured and after any provider failure.

## Conversation memory

`Conversation` keeps three bounded pieces of state in tab memory:

- `focus`: the active customer, used for supported pronouns and follow-ups.
- `pending`: an unsaved draft or clarification question.
- `last`: the most recent acknowledged posting, used for pinned undo review.

Each entry expires after five minutes. State resets on suspension, navigation, privacy mode, sign-in changes, shop changes and restore generations. Similar names require a choice. A new explicit name replaces the focus, and conflicting names clear it. Memory is never serialized as a financial fact.

Respectful Hindi references such as `unhone` and `unko` use the same bounded account focus. Narrative corrections such as `Actually 250 diye the` can revise only an existing unsaved draft. A correction without a draft returns guidance to the ledger; it cannot rewrite a posted entry. Tomorrow's reminder commands create a read-only calendar action.

## Optional provider boundary

`lib/integrations.js` exposes an optional server-side conversational provider. When `ANTHROPIC_API_KEY` is set, `POST /api/conversation` accepts only authenticated non-financial text and returns display text. The request contains the current text, route and language only. It does not contain ledger rows, balances, customer IDs or credentials.

The provider has a six-second timeout. A missing key, non-success response, timeout or network error returns no provider text, and the client keeps the deterministic local reply. The provider cannot call the financial engine. Provider availability is never presented as a completed financial action.

## Financial engine

The existing rules remain authoritative:

- integer-paise accounting and FIFO allocation;
- shop-scoped authentication and restore generations;
- idempotent operations and request receipts;
- audit history and versioned undo;
- encrypted device outbox and conflict reconciliation;
- server-confirmed versus locally queued acknowledgement states.

## Voice and interface states

The counter uses the existing microphone lifecycle and adds readable states for Ready, Listening, Understanding, Thinking, Speaking, Needs clarification and Needs your confirmation. Greetings do not open the financial review card or play a financial prompt. Text input remains available whenever recognition or speech synthesis is unavailable.

## Web workspace

The application serves native browser modules with no frontend build step. The service worker versions its shell using the contents of every public asset. Financial writes use `/api/sync`; an enabled encrypted outbox keeps pending operations on the device until their receipts are verified.

Dashboard and briefing requests use sequence numbers to discard superseded responses. Briefing evidence opens in native disclosure controls. Calendar follow-ups export a local iCalendar file. `npm run demo` opens a separate practice store and seeds it only when it has never been used.

Counter and business-assistant recognition share `createCounterSpeech`; both release capture and ignore stale callbacks on suspension or disposal. Business-assistant reads carry their originating shop ID and restore generation. Service-worker controller changes offer a deliberate reload and retain unsaved in-tab work until it is finished or cancelled.

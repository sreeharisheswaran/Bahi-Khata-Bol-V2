# Clean submission: start here

This package contains source, tests, documentation, empty example configuration and a synthetic demo scenario. It contains no installed dependencies, customer databases, private logs, credentials or development-machine settings. The normal development project is a separate directory.

## Start the practice shop

Install **Node.js 24.13 or later**. Extract the ZIP to a new folder and open a terminal in the folder containing `package.json`.

```sh
npm ci
npm run demo
```

Windows PowerShell can use `npm.cmd ci` and `npm.cmd run demo`. Open **http://127.0.0.1:3001**. No `.env` file or provider key is required. Do not copy example configuration for this local demonstration. If your shell already sets `PORT` or `DATA_DIR`, those values take precedence; use a clean terminal or explicitly choose an unused port and a new practice directory.

The first launch creates and seeds a real SQLite database under `data/demo`. Subsequent launches preserve it. A fresh seed contains six synthetic customers, three products, purchases, sales and an expense. Sharma ji starts at ₹460; the scripted ₹500 credit and corrected ₹250 payment leave ₹710. `demo/scenario.json` documents these expectations and is not used to replace server responses.

Choose Hinglish and verify **Preferences → Review every financial entry** before presenting. Use the microphone if the intended browser/language works; use the identical text commands immediately if recognition fails. No financial entry is a success until its receipt is verified. Follow [the two-minute demo](DEMO_SCRIPT.md).

To restore the demonstration to its starting state, use **Settings → Load demo shop** only in the visibly marked demo workspace and approve its separate-ledger reset. Do not reset any normal shop. Stop the server with Ctrl+C.

## Verify

```sh
npm test
npm run test:browser
npm run test:docker
```

Browser acceptance requires Chrome or Edge. On Windows PowerShell:

```powershell
$env:BROWSER_BIN='C:\Program Files\Google\Chrome\Application\chrome.exe'
npm.cmd run test:browser
```

On another system, set `BROWSER_BIN` to its installed Chromium-compatible browser executable. Docker acceptance requires Docker Desktop's running Linux engine and Compose; it uses a disposable volume and test credentials. See [the readiness results](READINESS_REPORT.md) for what actually ran on the preparation machine.

## Contents and integrity

`SUBMISSION_MANIFEST.json` lists each payload file's byte count and SHA-256 digest. The manifest excludes itself. Recompute a file digest with `Get-FileHash` in PowerShell or `sha256sum` on Linux. The accompanying archive checksum covers the delivered ZIP.

The package deliberately excludes `node_modules`, `.env` and private environment variants, `config.txt`, `continue.txt`, SQLite/JSON customer ledgers, WAL files, backups, logs, native-mobile projects and machine settings. `.env.example` remains empty for credentials. Existing example fleet configuration uses example hostnames and environment-variable names.

To create another clean directory from source, run `node scripts/package-submission.cjs <new-output-directory-outside-the-project>`. The builder uses an allowlist, rejects likely embedded credentials and refuses existing destinations. Archive that new directory with your platform's ZIP tool. Never copy a development folder wholesale for submission.

Use [the final pitch](PITCH.md), [judge Q&A](JUDGE_QA.md), [architecture](ARCHITECTURE.md) and [operating limits](OPERATIONS.md) during preparation.

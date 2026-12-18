<p align="center">
  <img src="docs/assets/vibium-sandbox-logo.png" alt="Vibium-Sandbox — Browser testing and defect reporting" width="640" />
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-All%20Rights%20Reserved-00796B" alt="All Rights Reserved" /></a>
</p>

Vibium Sandbox uses [Vibium](https://github.com/VibiumDev/vibium) to run browser tests against the deployed Sandbox Bank in Chrome. The local Command Center launches tests, displays live coverage and opens reports with screenshots, observations and reproduction steps.

The banking tests are based on **Sandbox Bank**, the practice application from **Agents-Sandbox** (formerly **Agents-Playground**). [Explore the live bank](https://agents-playground-app.onrender.com/app) or [view the Agents-Sandbox repository on GitHub](https://github.com/asaf-1/Agents-Sandbox).

The Command Center runs against the deployed website. Separate terminal tools exercise local simulations and deliberately planted faults. Their results do not establish live bank coverage.

<p align="center">
  <img src="docs/assets/command-center.gif" alt="Vibium Sandbox Command Center walkthrough showing test suites, exploration, visual testing, benchmark results and analytics, then opening a live regression report with 13 passed checks." width="960" />
</p>

## Installation

Install Git, Node.js 22 or later and npm. Run the following commands from a terminal.

```sh
git clone https://github.com/asaf-1/Vibium-Sandbox.git
cd Vibium-Sandbox
npm ci
npx vibium setup browser
```

The lockfile pins Vibium 26.11.16. The setup command downloads Chrome for Testing if needed. On Windows, use `npm.cmd` and `npx.cmd` if PowerShell blocks npm scripts.

## Command center

After installation, double-click **Command Center.cmd** on Windows or run `npm run center` and open [the local command center](http://127.0.0.1:4317/). Keep the server window open.

1. Choose **Check bank connection** for a read-only first run. Allow up to five minutes for Render to wake up.
2. For authorized sandbox writes, choose **Customer session** or **Own transfer**. Both create a disposable customer. The transfer also moves $1 between that customer's own accounts.
3. Select **Open full report** or choose a report under **Live run history**. The Command Center serves the seven deployed workflows and the read-only benchmark.

The local server runs one job at a time. Stopping a run closes the worker and cannot undo a submitted registration or transfer. Review available evidence before starting another run. Closing the tab leaves the server running. Press Ctrl+C in the terminal to stop it.

### Live commands and side effects

Run these commands from the repository root. A fresh installation can run all seven workflows and the readiness benchmark without the private QA kit. Only live exploration additionally needs a signed-in Codex CLI. Use the write workflows only with permission to create sandbox data. Generated customers remain on the deployed site after logout.

| Command Center               | Terminal command                                                     | Checks | Data created on the bank                  |
| ---------------------------- | -------------------------------------------------------------------- | -----: | ----------------------------------------- |
| Live bank / Connection only  | `npm run bank:connect`                                               |      2 | None                                      |
| Live bank / Customer session | `npm run bank:session`                                               |      5 | One customer                              |
| Live bank / Own transfer     | `npm run bank:transfer`                                              |      9 | One customer and one $1 internal transfer |
| Test suites                  | `npm run bank:regression`                                            |     13 | One customer and a synthetic payee        |
| Explore / Discovery          | `npm run bank:explore -- discover`                                   |      9 | One customer                              |
| Explore / Transfer drafts    | `npm run bank:explore -- limits` or `npm run bank:explore -- drafts` |      9 | One customer                              |
| Visual testing               | `npm run bank:visual`                                                |      4 | None                                      |
| Benchmark                    | `npm run bank:benchmark`                                             |      3 | None                                      |

A completed run writes `index.html`, `summary.json`, `summary.md` and per-check evidence under `reports/qa-*/`. A blocked run can stop before the planned check count. Check the last recorded step before repeating any write.

### Live analytics and benchmark

**Analytics** reads retained live reports without opening a browser. It groups results by workflow and Vibium version, counts blocked runs separately and shows median elapsed time for successful runs. Verification replays and benchmark rounds are excluded from primary totals. The latest result links to its evidence. Expired reports and older records without verified targets cannot be counted as live evidence.

**Benchmark** or `npm run bank:benchmark` launches three fresh Chrome sessions sequentially. Each opens the deployed login page and checks the readiness endpoint. The clock starts before browser launch and stops when readiness is confirmed. The first unavailable check blocks the round. Only complete rounds have a median. This is a browser readiness measurement, including network and possible wake-up delays. It creates no customer and makes no Codex calls. Saved rounds are available under Benchmark.

### Live regression suite

Select **Test suites** and **Run live regression**, or run `npm run bank:regression`. Each run leaves a disposable sandbox customer and a synthetic bill payee. No transfer or payment is confirmed.

The 13 checks cover registration and session boundaries, the USD total, own-account choices, blank and over-balance amounts, returning from review, the native minimum-date constraint, unchanged balances after reload and observed HTTP statuses. The date check sets the live date input to one day below its declared minimum and reads browser validity. It does not submit the form or test server-side scheduling. Currency coverage is limited to USD display and addition.

Vibium observes the last response code for each of five approved bank endpoints during the run. Reports omit headers, URLs, request bodies and response bodies. Missing or unexpected codes require review. They do not independently prove a bank defect.

### Live exploration

All Explore modes require a recent Codex CLI signed in with ChatGPT. Each run creates one disposable customer. Browser actions use the deployed site. A missing control or unsupported decision stops the run without switching to local data.

#### Discover banking workflows

Choose **Explore → Discover banking workflows → Start live discovery** or run `npm run bank:explore -- discover`. Codex chooses the order of four visible Money menu pages and generates numeric inputs using up to eight decisions. Vibium checks the live controls before acting. Each trial returns to the account overview and compares Checking, Savings and the total. The report records the page, input, actions and result alongside the five session checks.

| Workflow      | Generated input                   | What the check establishes                            |
| ------------- | --------------------------------- | ----------------------------------------------------- |
| Own transfer  | $0.01 to $4.99                    | Review displays the amount and Back preserves it.     |
| Bill payee    | Four to six digits after QA       | The unsaved name and reference survive focus changes. |
| Loan quote    | $1,000 to $9,000 in whole dollars | Displayed principal plus interest matches the total.  |
| Money request | $0.01 to $99.99                   | Editing the memo preserves the requested amount.      |

When a previous successful discovery report is available, the next run starts on a different eligible page and chooses inputs from the opposite half of each numeric range. Only validated numbers and workflow identifiers are reused. This varies consecutive runs without guaranteeing exhaustive coverage.

The browser never clicks Confirm, Save payee, Submit loan or Send request in discovery mode. These checks cover drafts and displayed arithmetic. They do not establish that a submitted transaction would succeed or that a quoted rate is correct. New routes and controls require review before automation. Codex receives approved page and control names, generated input values and prior outcomes. The runner keeps credentials and account identifiers out of those prompts.

#### Transfer-only exploration

Choose **Explore** and select transfer limits or draft interruption. The terminal equivalents are `npm run bank:explore -- limits` and `npm run bank:explore -- drafts`. These modes use up to three Codex decisions.

Vibium opens the deployed transfer form. Codex chooses from seven predefined amount categories and selects Back or reload after a valid review. Rejected amounts return to the form through reload. Subsequent decisions receive the prior trial labels and concise observations. The runner checks actual amounts, validation errors and balances in another tab, then verifies the original overview after reload and signs out. It never confirms transfers or retries writes. The report records the attempted cases. Unchosen combinations remain untested.

### Visual testing and defect review

**Visual testing** runs `npm run bank:visual` against the signed-out login and signup forms at 1280 by 900 and 390 by 844. It checks form control visibility, overlap and horizontal overflow without submitting forms. Open the report to review all four screenshots. Until approval, a pass covers layout only.

The terminal and JSON evidence show the candidate ID. After manually reviewing all four images, use `npm run bank:visual -- --approve <candidate-id>` with the reviewed ID. Reference sets live in `artifacts/live-visual/`. Future runs compare screenshots against the approved set. Moving content can change pixels. Differences require human review.

**Investigate** summarizes saved issues and links to original live reports without launching a browser. **Defect lifecycle** groups retained suspected findings and shows replay guidance. **Verify** repeats an eligible visual or regression suite in a fresh browser. Regression creates one customer and payee. An explicit replay can show that a finding recurred, was absent or could not be evaluated. A passing replay alone cannot establish a fix. Other workflows require manual review. Blocked checks alone never enable replay.

### Live coverage

Each row shows retained runs, passes and the latest outcome with a link to its evidence. A blocked run is not a confirmed bank defect. The mixed archive remains available separately on disk. Storage cleanup still applies to all reports.

To compare with an existing bank suite, place an authorized JSON export in the ignored file `artifacts/imports/bank-inventory.json`. Use a top-level `date` (YYYY-MM-DD) and a nonempty `tests` array. Each entry needs a unique string `id` and one reviewed `workflow` value of `bank` (connection), `session`, `transfer`, `regression`, `liveExplore`, `discover`, `visual` or `unmapped`. The maximum file size is 2 MB. Omit credentials and customer data. A missing or invalid inventory leaves overlap unknown. Mappings describe workflow overlap only. They cannot establish identical assertions or show which defects another suite missed.

For inventory changes, supply an older export at `artifacts/imports/bank-inventory.previous.json` in the same format. The dashboard compares IDs and counts additions, removals, changed workflow mappings and newly unmapped tests. A previous inventory must predate the current one.

### How the Command Center works

```mermaid
flowchart TD
    CC["Command Center"] --> Check["Connection only"]
    CC --> Bench["Benchmark - three fresh sessions"]
    Bench --> Browser
    Evidence --> Analytics["Live analytics"]
    CC --> Suite["Test suites - Live regression"]
    Suite --> Browser
    CC --> Explore["Explore - Discovery or transfer drafts"]
    Explore --> Browser
    CC --> Visual["Visual testing"]
    Visual --> Browser
    CC --> Verify["Verify eligible finding"]
    Verify --> Browser
    Evidence --> Investigate["Investigate saved results"]
    CC --> Session["Customer session"]
    CC --> Transfer["Own transfer - $1"]
    Check --> Browser["Vibium + Chrome"]
    Session --> Browser
    Transfer --> Browser
    Browser --> Bank["Deployed Sandbox Bank"]
    Bank --> Evidence["Local reports and evidence"]
    Evidence --> Recent["Live run history"]
```

## Local framework examples from the terminal

```sh
npm run test:local -- --clean
```

This runs four checks on local practice pages. A successful run exits with code 0 and prints a **QA report** link. Open that link or `reports/history.html` to review the results. The local server and browser close automatically. No separate bank or AI account is required.

## Local framework features

| Feature                                         | Behavior                                                                                                                                             |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scripted regression                             | Submits forms, checks the saved receipt and verifies it again after reload.                                                                          |
| Guided exploration                              | Codex chooses actions from visible controls and assesses receipts. Vibium operates the browser and replays reported problems on fresh pages.         |
| Test generation                                 | Reproduced defects in the three supported workflows produce TypeScript candidates. Each must catch the exact faulty result and pass on a clean page. |
| Visual regression                               | Compares desktop and phone-width screenshots and checks visibility, position, overlap and horizontal overflow.                                       |
| Locator comparison                              | Measures CSS, labels or text, accessible roles and names, local descriptions and image matching against the same six controls.                       |
| Reporting                                       | Writes an HTML dashboard, Markdown defect reports, JSON evidence and a local run history.                                                            |
| [Adaptive input checks](#adaptive-input-checks) | Chooses follow-up inputs based on the browser response and replays unexpected results.                                                               |
| [Mission benchmark](#mission-benchmark)         | Scores detections, misses, false alarms and reproductions alongside elapsed time and Codex usage.                                                    |
| [Report storage](#report-storage)               | Consolidates run statistics and removes eligible expired evidence while preserving findings.                                                         |

## Local framework commands

| Command                                  | Purpose                                                              | Expected outcome                                               |
| ---------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------- |
| `npm run test:local -- --clean`          | Run clean payment and currency cases twice                           | Exit 0                                                         |
| `npm run test:local`                     | Include deliberately faulty receipts                                 | Exit 1 when the defects are caught                             |
| `npm run test:edges`                     | Run twelve adaptive checks on transfer and payment forms             | Exit 0 for clean, 1 for suspected findings, 2 for interruption |
| `npm run visual`                         | Compare six screenshots across three pages                           | Exit 0 if unchanged                                            |
| `npm run visual:demo`                    | Add four deliberate layout changes                                   | Exit 1 when changes are found                                  |
| `npm run visual:capture`                 | Capture proposed visual references                                   | Inspect all six images before approval                         |
| `npm run visual:approve -- REFERENCE_ID` | Approve a reviewed reference set by its exact ID                     | Updates the local reference used for comparison                |
| `npm run explore`                        | Run six guided cases and verify generated tests                      | Exit 0 if all controls and detections score correctly          |
| `npm run locators`                       | Measure accuracy and lookup time across 90 trials                    | Review `reports/phase3.md` and the dashboard                   |
| `npm run analytics`                      | Rebuild history and analytics from retained reports                  | Open `reports/analytics.html`                                  |
| `npm run review -- reports/RUN_ID`       | Rebuild a report from a scored run directory containing `score.json` | New evidence review without a browser run                      |
| `npm run typecheck`                      | Check TypeScript without emitting files                              | Exit 0 if valid                                                |
| `npm run test:framework`                 | Test the runner, reporting, generator and visual checks              | Exit 0 if all tests pass                                       |

Of the commands above, only `npm run explore` requires Codex. It uses a recent Codex CLI signed into ChatGPT and consumes the account's Codex allowance. The browser stays on local simulation pages. The runner sends synthetic page text, control names and receipts to Codex. It accepts no external target URL.

### Local simulation missions

Replace `RUN_ID` with a folder name from `reports/` and `BUG_ID` with a finding ID from the original mission. Planning, custom exploration and fresh benchmarks require the private QA kit and a signed-in Codex CLI.

| Command                                                       | Result                                                                                                 |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `npm run mission -- "Explore transfers after reload"`         | Preview a plan in `reports/mission-*/plan.json` without operating the browser. This still calls Codex. |
| `npm run mission:explore -- "Explore transfers after reload"` | Run a clean case and a planted case, then replay discrepancies on fresh pages.                         |
| `npm run mission:benchmark`                                   | Run all three workflows and save a scorecard.                                                          |
| `npm run mission:verify -- BUG_ID RUN_ID`                     | Replay offline. Exit 0 means verified fixed, 1 means reproduced and 2 means blocked or inconclusive.   |
| `npm run mission:investigate -- RUN_ID`                       | Review saved evidence offline and suggest the next diagnostic.                                         |
| `npm run mission:investigate -- --import sample.json`         | Analyze a sanitized Playwright JSON report from `artifacts/imports/sample.json` locally.               |

For manual experiments, `npm run hunt` and `npm run benchmark` wait for independent operators to submit observations. See the [operator instructions](docs/exploration.md) before starting either command.

## Adaptive input checks

Run `npm run test:edges`. Vibium tries six starting inputs and chooses a follow-up for each based on the browser response. These twelve checks use the existing local forms with fault injection disabled. They run offline without Codex.

The practice forms support a $25 transfer and a payment on 2027-01-15. The checks assume ordinary decimal USD input with up to two fractional digits, strict YYYY-MM-DD dates and a chance to correct invalid entries. Treat deviations as suspected issues until those assumptions are reviewed. Each unexpected result gets a fresh replay, screenshots and a plain-English report. Exit codes are 0 for clean, 1 for findings and 2 for interruption.

## Mission benchmark

The terminal benchmark uses local practice pages. Its scores describe the simulation only.

Each round tests transfers, scheduled payments and currency formatting. Each workflow gets one clean case and one planted defect in random order. Replays and regression checks do not add trials.

Open the printed `benchmark.md` path for results and links to the browser evidence. The same folder contains `metrics.json`. Timing covers the entire mission, including replays. Missing token counts appear as unavailable. Misses, false alarms, inconclusive cases and failed reproductions return a nonzero exit code.

To combine saved rounds offline, run `npm run mission:benchmark -- explore-123 explore-456` with your own run IDs. Use distinct completed three-workflow missions from the same simulator build. Results describe these specific simulated cases.

## Reports and evidence

Each run writes to its own directory under `reports/`. The dashboard links to individual findings, screenshots when available, and generated test results. Defect reports describe user impact, reproduction steps, expected and actual behavior, and repeat observations.

The reporting layer distinguishes suspected product issues, confirmed simulation defects and failures in test setup or browser automation. The HTML dashboard opens directly from disk. Reports, visual references and raw artifacts are ignored by Git. Review evidence for sensitive information before sharing it.

### Report storage

For the separate mixed archive, open `reports/history.html` directly. This dashboard lists retained reports and consolidated statistics from `reports/statistics.json`. The latest full report appears first.

After a standard suite or mission finishes, the shared reporter keeps the five most recent eligible successful runs, the latest successful non-replay per deployed workflow and 30 days of failed evidence. Findings, verification and investigation reports, referenced evidence, incomplete runs and unrecognized folders are protected. The policy applies to the default `reports/` directory only. Separate screenshots under `artifacts/` are outside its scope.

**Clear old reports** in the Command Center applies the same policy immediately. Expired evidence is permanently deleted after the statistics file is saved. The analytics charts use retained reports.

## Offline analytics

Open the mixed archive at `reports/analytics.html` after a run to compare scripted, autonomous and visual checks. Filter by date, test type, scenario, feature, viewport or status. Select a chart bar to open the execution details, then choose **Trace** to follow a finding across runs.

The shared reporter updates this offline dashboard automatically, including after failed tests. Run `npm run analytics` to rebuild it from saved reports without launching a browser. Generated reports stay local.

## Live bank workflow details

### Connection only

Run `npm run bank:connect` or use **Live bank** in the Command Center. This requires internet access and a working Vibium browser. It uses the fixed host `agents-playground-app.onrender.com` independently of the external suite's `TARGET_URL` setting.

1. Open `/app/login` in a fresh browser, allow up to five minutes for startup, and check the HTTP response, bank title, email and password fields, submit button and sign-up link.
2. Open `/api/bank/health/ready` and require HTTP 200 with a JSON status of `ready`.

The check submits no forms and uses no credentials or Codex calls. Exit 0 confirms both checks. Exit 2 means the connection could not be verified. Inspect the local report before diagnosing a bank defect. Passing this check does not establish that registration, authentication or transfers work.

### Customer session

Choose **Live bank → Customer session → Create customer and test session** or run `npm run bank:session`. Each run creates one new account on the deployed practice site. Use this only when authorized to create sandbox data. The account remains on the server after logout.

Vibium registers a synthetic customer through the website, checks the profile identity after reload, signs out and reopens the protected page. It signs back in with the same credentials and verifies that the final logout survives a reload. The test makes no transfers. Credentials are generated in memory. The report records the five outcomes and a final signed-out screenshot. Exit 2 means a step could not be confirmed. Check the report before retrying because registration may already have succeeded.

### Own-account transfer

Run `npm run bank:transfer` or select **Create customer and transfer $1**. Only use this when authorized to create a permanent sandbox account and transaction. The browser verifies the account selections, amount and memo before confirming once. It checks the receipt, balances and unchanged total after reload, then matches the debit and credit using the memo and checks logout. Credentials stay in memory. A blocked check may leave a completed transfer. Never assume the transfer failed because a later check stopped.

## External bank suite

`npm test` expects a separately running [Sandbox Bank](https://github.com/asaf-1/Agents-Sandbox) at `http://127.0.0.1:4173/app` by default. These tests cover authentication, account balances, transfers, form validation, locators and basic availability. They create test customers and perform simulated transactions. Use an authorized disposable test instance.

| Command                    | Scope                                                                                                                               |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `npm run smoke`            | Check readiness, title and screenshot capture                                                                                       |
| `npm run flow`             | Register, sign in, transfer funds and verify reloaded balances                                                                      |
| `npm test`                 | Run the end-to-end suite sequentially                                                                                               |
| `npm run reliability -- 5` | Repeat the transfer workflow in five separate processes                                                                             |
| `npm run agent`            | Run the optional legacy Claude Code suite against the configured bank. Requires a separate sign-in and consumes subscription usage. |

## Documentation

- [Analytics, metric definitions and fix verification](docs/analytics.md)
- [Local visual testing and reference approval](docs/visual-testing.md)
- [Local Codex exploration, candidate tests and manual benchmarks](docs/exploration.md)
- [Configuration, reports and troubleshooting](docs/operations.md)
- [Test scripts](scripts/) · [Framework](framework/) · [Test cases](tests/)

## License

Copyright © 2026 Asaf Nuri ([asaf-1](https://github.com/asaf-1)).

[All rights reserved](LICENSE). This repository is available for reading and review. Reuse requires written permission from the copyright holder. Third-party components retain their own licenses. Earlier versions released under Apache 2.0 remain subject to that license.

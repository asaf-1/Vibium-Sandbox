<p align="center">
  <img src="docs/assets/vibium-sandbox-logo.png" alt="Vibium-Sandbox — Browser testing and defect reporting" width="640" />
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-All%20Rights%20Reserved-00796B" alt="All Rights Reserved" /></a>
</p>

This repository uses [Vibium](https://github.com/VibiumDev/vibium) to test browser workflows in Chrome. It includes local banking simulations, scripted tests, guided Codex exploration, visual comparisons and automatic defect reports.

The banking tests are based on **Sandbox Bank**, the practice application from **Agents-Sandbox** (formerly **Agents-Playground**). [Explore the live bank](https://agents-playground-app.onrender.com/app) or [view the Agents-Sandbox repository on GitHub](https://github.com/asaf-1/Agents-Sandbox).

The local simulations cover transfers, scheduled payments and currency formatting. They include deliberately faulty variants and matching clean controls. A separate end-to-end suite targets a running Sandbox Bank instance.

<p align="center">
  <img src="docs/assets/command-center.gif" alt="Vibium Sandbox runs ten visual checks, reports four planted defects, highlights a missing Transfer button and displays the execution history." width="900" />
</p>

The visual demo intentionally fails when it detects the four planted layout defects. The report shows the reference, the current page and the changed pixels.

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

1. Select **Clean controls** and click **Run tests**. Four checks should pass.
2. Select **Open full report** for check details, screenshots and evidence.
3. Try **Visual defect demo** to inspect four planted layout problems. The demo and **Regression tests** deliberately return a failed result when they detect the seeded defects.
4. Use **Run history** to review earlier reports and **Analytics** to compare results.

The server listens on the local computer and runs one job at a time. All six suites use local practice pages. The external bank suite is unavailable through this interface.

### How the Command Center works

You can start a browser run or inspect saved evidence offline. A coverage draft opens in Explore and waits for you to start it.

```mermaid
flowchart TD
    CC["Command Center"] --> Run["Test suites · Explore · Verify"]
    CC --> Bench["New benchmark round"]
    CC --> Saved["Saved runs"]
    Run --> Browser["Vibium + Chrome"]
    Bench --> Browser
    Browser --> Bank["Local bank simulations"]
    Bank --> Reports["Run reports and evidence"]
    Saved --> Reports
    Reports --> Scores["Benchmark scorecards"]
    Reports --> History["History · Analytics · Defects"]
    Reports --> Review["Investigate offline"]
    Reports --> Coverage["Coverage and plans"]
    Contract["Optional QA-CONTRACT.md"] -.-> Coverage
    Import["Sanitized JSON import"] -.-> Review
    classDef primary fill:#10283f,stroke:#10283f,color:#ffffff
    classDef result fill:#d6f8ec,stroke:#058672,color:#10283f
    class CC,Browser primary
    class Reports,Scores,History,Coverage,Review result
```

### Choose a workflow

After a fresh clone, start with **Test suites**. Clean controls, regression tests, adaptive input checks and both visual suites run without an AI account. **Codex exploration** runs a predefined set of cases with a signed-in Codex CLI. The optional private QA kit for custom missions is excluded from this repository.

- **Explore** accepts a supported request such as `Explore transfers after reload`. It requires the private QA kit and a signed-in Codex CLI. Simulated observations go to Codex.
- **Verify** replays a saved Explore receipt finding twice on fresh local pages. Choose the finding and its original run to check whether the symptom still occurs. Visual and adaptive input findings are outside this workflow.
- **Investigate** reviews evidence from a completed run or a sanitized JSON export in `artifacts/imports/`. It explains the result without opening the bank or rerunning the test.
- **Benchmark** runs a six-case round with the private QA kit and Codex. Choose **Saved results** to review existing rounds offline.

Verify and Investigate run locally without a Codex call. Select **Open full report** after a job finishes to review the evidence. Use **Defects** to trace a finding across runs or **Coverage & plans** to review missing checks and preview a retest.

**Stop run** interrupts the active process. An interrupted run may leave partial evidence without a final report. Closing the tab leaves the server running. Press Ctrl+C in its terminal to stop it.

## First run from the terminal

```sh
npm run test:local -- --clean
```

This runs four checks on local practice pages. A successful run exits with code 0 and prints a **QA report** link. Open that link or `reports/history.html` to review the results. The local server and browser close automatically. No separate bank or AI account is required.

## Features

| Feature | Behavior |
| --- | --- |
| Scripted regression | Submits forms, checks the saved receipt and verifies it again after reload. |
| Guided exploration | Codex chooses actions from visible controls and assesses receipts. Vibium operates the browser and replays reported problems on fresh pages. |
| Test generation | Reproduced defects in the three supported workflows produce TypeScript candidates. Each must catch the exact faulty result and pass on a clean page. |
| Visual regression | Compares desktop and phone-width screenshots and checks visibility, position, overlap and horizontal overflow. |
| Locator comparison | Measures CSS, labels or text, accessible roles and names, local descriptions and image matching against the same six controls. |
| Reporting | Writes an HTML dashboard, Markdown defect reports, JSON evidence and a local run history. |
| [Adaptive input checks](#adaptive-input-checks) | Chooses follow-up inputs based on the browser response and replays unexpected results. |
| [Mission benchmark](#mission-benchmark) | Scores detections, misses, false alarms and reproductions alongside elapsed time and Codex usage. |
| [Defect lifecycle and coverage](#defects-coverage-and-mission-plans) | Tracks findings across runs and drafts checks for gaps in local simulation coverage. |
| [Report storage](#report-storage) | Consolidates run statistics and removes eligible expired evidence while preserving findings. |

## Local commands

| Command | Purpose | Expected outcome |
| --- | --- | --- |
| `npm run center` | Start the Command Center | Open `http://127.0.0.1:4317/` |
| `npm run test:local -- --clean` | Run clean payment and currency cases twice | Exit 0 |
| `npm run test:local` | Include deliberately faulty receipts | Exit 1 when the defects are caught |
| `npm run test:edges` | Run twelve adaptive checks on transfer and payment forms | Exit 0 for clean, 1 for suspected findings, 2 for interruption |
| `npm run visual` | Compare six screenshots across three pages | Exit 0 if unchanged |
| `npm run visual:demo` | Add four deliberate layout changes | Exit 1 when changes are found |
| `npm run visual:capture` | Capture proposed visual references | Inspect all six images before approval |
| `npm run visual:approve -- REFERENCE_ID` | Approve a reviewed reference set by its exact ID | Updates the local reference used for comparison |
| `npm run explore` | Run six guided cases and verify generated tests | Exit 0 if all controls and detections score correctly |
| `npm run locators` | Measure accuracy and lookup time across 90 trials | Review `reports/phase3.md` and the dashboard |
| `npm run analytics` | Rebuild history and analytics from retained reports | Open `reports/analytics.html` |
| `npm run review -- reports/RUN_ID` | Rebuild a report from a scored run directory containing `score.json` | New evidence review without a browser run |
| `npm run typecheck` | Check TypeScript without emitting files | Exit 0 if valid |
| `npm run test:framework` | Test the runner, reporting, generator and visual checks | Exit 0 if all tests pass |

Of the commands above, only `npm run explore` requires Codex. It uses a recent Codex CLI signed into ChatGPT and consumes the account's Codex allowance. The browser stays on local simulation pages. The runner sends synthetic page text, control names and receipts to Codex. It accepts no external target URL.

### Mission commands

Replace `RUN_ID` with a folder name from `reports/` and `BUG_ID` with a finding ID from the original mission. Planning, custom exploration and fresh benchmarks require the private QA kit and a signed-in Codex CLI.

| Command | Result |
| --- | --- |
| `npm run mission -- "Explore transfers after reload"` | Preview a plan in `reports/mission-*/plan.json` without operating the browser. This still calls Codex. |
| `npm run mission:explore -- "Explore transfers after reload"` | Run a clean case and a planted case, then replay discrepancies on fresh pages. |
| `npm run mission:benchmark` | Run all three workflows and save a scorecard. |
| `npm run mission:verify -- BUG_ID RUN_ID` | Replay offline. Exit 0 means verified fixed, 1 means reproduced and 2 means blocked or inconclusive. |
| `npm run mission:investigate -- RUN_ID` | Review saved evidence offline and suggest the next diagnostic. |
| `npm run mission:investigate -- --import sample.json` | Analyze a sanitized Playwright JSON report from `artifacts/imports/sample.json` locally. |

For manual experiments, `npm run hunt` and `npm run benchmark` wait for independent operators to submit observations. See the [operator instructions](docs/exploration.md) before starting either command.

## Defects, coverage and mission plans

In the Command Center, open **Defects** to filter by source and status. Expand a finding to see its report history. A repeat in a separate run is recurring. A linked, successful verification on the matching target can mark an unseeded issue fixed. A later observation reopens it. An ordinary passing run, missing evidence or a planted fault cannot establish a fix.

<p align="center">
  <img src="docs/assets/defect-history.gif" alt="Filter the defect list by source and status, expand a recurring transfer finding and open the original report." width="900" />
</p>

### From coverage gaps to mission drafts

**Coverage & plans** shows local mission evidence for the current simulator build. An optional, Git-ignored `QA-CONTRACT.md` in the Vibium root supplies a local inventory. The server rereads it when the dashboard refreshes. No other repository or website is queried. To use the contract, supply a local export in this format.

```markdown
Version: 1.0
Date: 2026-12-16

| Feature ID | Revision |
| --- | --- |
| TRF-001 | 1 |
| PAY-001 | 1 |
| CUR-001 | 1 |
```

Use a unique ID and positive integer revision per feature. Increment the revision for behavior changes. The initial local definitions use revision 1. Additional columns are ignored. A missing or invalid inventory leaves local evidence available. An omitted ID does not remove a local feature.

Coverage gaps generate a draft using reviewed local controls. **Review draft** or **Preview retest** fills in Explore. Only **Start exploration** runs the mission. A changed revision still needs a requirements review and simulator update. New IDs receive a planning checklist until a local workflow is registered. Local evidence cannot certify the external application.

<p align="center">
  <img src="docs/assets/coverage-plans.gif" alt="A sample contract flags a changed transfer rule and a new feature. Review draft opens the transfer check in Explore without running it." width="900" />
</p>

## Adaptive input checks

Choose **Test suites → Adaptive input checks** or run `npm run test:edges`. Vibium tries six starting inputs and chooses a follow-up for each based on the browser response. These twelve checks use the existing local forms with fault injection disabled. They run offline without Codex.

The practice forms support a $25 transfer and a payment on 2027-01-15. The checks assume ordinary decimal USD input with up to two fractional digits, strict YYYY-MM-DD dates and a chance to correct invalid entries. Treat deviations as suspected issues until those assumptions are reviewed. Each unexpected result gets a fresh replay, screenshots and a plain-English report. Exit codes are 0 for clean, 1 for findings and 2 for interruption.

## Mission benchmark

Open **Benchmark** in the Command Center. Choose **Run new benchmark** for a fresh six-case round. Watch progress under **Execution** and open the full report for screenshots and findings. Each completed benchmark also saves Markdown and JSON under `reports/mission-benchmark-*/`.

Use **Saved results** to review eligible three-workflow missions offline. Select a combined entry to pool rounds from the same simulator build. **Found** counts correctly identified planted defects, **Clean** counts correctly cleared controls and **Repeated** counts detections reproduced on a fresh page. Interrupted rounds stay out of the scorecard.

<p align="center">
  <img src="docs/assets/benchmark-results.gif" alt="Switch from one six-case benchmark to three combined rounds, compare workflow scores and open a round's evidence." width="900" />
</p>

Each round tests transfers, scheduled payments and currency formatting. Each workflow gets one clean case and one planted defect in random order. Replays and regression checks do not add trials.

Open the printed `benchmark.md` path for results and links to the browser evidence. The same folder contains `metrics.json`. Timing covers the entire mission, including replays. Missing token counts appear as unavailable. Misses, false alarms, inconclusive cases and failed reproductions return a nonzero exit code.

To combine saved rounds offline, run `npm run mission:benchmark -- explore-123 explore-456` with your own run IDs. Use distinct completed three-workflow missions from the same simulator build. Results describe these specific simulated cases.

## Reports and evidence

Each run writes to its own directory under `reports/`. The dashboard links to individual findings, screenshots when available, and generated test results. Defect reports describe user impact, reproduction steps, expected and actual behavior, and repeat observations.

The reporting layer distinguishes suspected product issues, confirmed simulation defects and failures in test setup or browser automation. The HTML dashboard opens directly from disk. Reports, visual references and raw artifacts are ignored by Git. Review evidence for sensitive information before sharing it.

### Report storage

Open **Run history** in the Command Center or open `reports/history.html` directly. This dashboard lists retained reports and consolidated statistics from `reports/statistics.json`. The latest full report appears first.

After a standard suite or mission finishes, the shared reporter keeps the five most recent eligible successful runs and 30 days of failed evidence. Findings, verification and investigation reports, referenced evidence, incomplete runs and unrecognized folders are protected. The policy applies to the default `reports/` directory only. Separate screenshots under `artifacts/` are outside its scope.

**Clear old reports** in the Command Center applies the same policy immediately. Expired evidence is permanently deleted after the statistics file is saved. The analytics charts use retained reports.

## Quality analytics

Open `reports/analytics.html` after a run to compare scripted, autonomous and visual checks. Filter by date, test type, scenario, feature, viewport or status. Select a chart bar to open the execution details, then choose **Trace** to follow a finding across runs.

The shared reporter updates this offline dashboard automatically, including after failed tests. Run `npm run analytics` to rebuild it from saved reports without launching a browser. Generated reports stay local.

## External bank suite

`npm test` expects a separately running [Sandbox Bank](https://github.com/asaf-1/Agents-Sandbox) at `http://127.0.0.1:4173/app` by default. The 41 tests cover authentication, account balances, transfers, form validation, locators and basic availability. They create test customers and perform simulated transactions. Use an authorized disposable test instance.

| Command | Scope |
| --- | --- |
| `npm run smoke` | Check readiness, title and screenshot capture |
| `npm run flow` | Register, sign in, transfer funds and verify reloaded balances |
| `npm test` | Run the end-to-end suite sequentially |
| `npm run reliability -- 5` | Repeat the transfer workflow in five separate processes |
| `npm run agent` | Run the optional legacy Claude Code suite against the configured bank. Requires a separate sign-in and consumes subscription usage. |

## Documentation

- [Analytics, metric definitions and fix verification](docs/analytics.md)
- [Visual testing and reference approval](docs/visual-testing.md)
- [Codex exploration, candidate tests and manual benchmarks](docs/exploration.md)
- [Configuration, reports and troubleshooting](docs/operations.md)
- [Test scripts](scripts/) · [Framework](framework/) · [Test cases](tests/)

## License

Copyright © 2026 Asaf Nuri ([asaf-1](https://github.com/asaf-1)).

[All rights reserved](LICENSE). This repository is available for reading and review. Reuse requires written permission from the copyright holder. Third-party components retain their own licenses. Earlier versions released under Apache 2.0 remain subject to that license.

# Vibium Sandbox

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

The server listens on the local computer and runs one suite at a time. **Visual comparison** checks the current reference. **Codex exploration** requires a signed-in Codex CLI and sends simulated observations to Codex. All five suites use local practice pages. The external bank suite is unavailable through this interface.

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

## Local commands

| Command | Purpose | Expected outcome |
| --- | --- | --- |
| `npm run test:local -- --clean` | Run clean payment and currency cases twice | Exit 0 |
| `npm run test:local` | Include deliberately faulty receipts | Exit 1 when the defects are caught |
| `npm run visual` | Compare six screenshots across three pages | Exit 0 if unchanged |
| `npm run visual:demo` | Add four deliberate layout changes | Exit 1 when changes are found |
| `npm run explore` | Run six guided cases and verify generated tests | Exit 0 if all controls and detections score correctly |
| `npm run locators` | Measure accuracy and lookup time across 90 trials | Review `reports/phase3.md` and the dashboard |
| `npm run typecheck` | Check TypeScript without emitting files | Exit 0 if valid |
| `npm run test:framework` | Test the runner, reporting, generator and visual checks | Exit 0 if all tests pass |

Only `npm run explore` in this table needs Codex. It requires a recent Codex CLI signed into ChatGPT and uses the account's Codex allowance. The browser stays on local simulation pages. The runner sends synthetic page text, control names and receipts to Codex. It accepts no external target URL.

## Reports and evidence

Each run writes to its own directory under `reports/`. The dashboard links to individual findings, screenshots when available, and generated test results. Defect reports describe user impact, reproduction steps, expected and actual behavior, and repeat observations.

The reporting layer distinguishes suspected product issues, confirmed simulation defects and failures in test setup or browser automation. The HTML dashboard opens directly from disk. Reports, visual references and raw artifacts are ignored by Git. Review evidence for sensitive information before sharing it.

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

## Documentation

- [Analytics, metric definitions and fix verification](docs/analytics.md)
- [Visual testing and reference approval](docs/visual-testing.md)
- [Codex exploration, candidate tests and manual benchmarks](docs/exploration.md)
- [Configuration, reports and troubleshooting](docs/operations.md)
- [Test scripts](scripts/) · [Framework](framework/) · [Test cases](tests/)

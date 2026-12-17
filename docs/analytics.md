# Quality analytics

## Live Command Center

Use **Analytics** at [the Command Center](http://127.0.0.1:4317/) for deployed workflows. Totals cover retained primary runs. Results are grouped by workflow and Vibium version. Medians use successful elapsed times, including setup. A blocked result means incomplete evidence. Review rounds and benchmark rounds are separate.

**Benchmark** starts three fresh browsers in sequence. The measurement includes launch, login-page checks and readiness, and excludes shutdown. Three successful samples are required for the median. Retained rounds link to the original reports. Network conditions, startup delays and the deployed build may differ between rounds.

## Mixed offline archive

Open `reports/analytics.html` in a browser with JavaScript enabled. All charts and data are embedded locally. The shared reporter rebuilds the page after a completed run, including a failing run. This covers `npm run explore`, `npm run test:local`, `npm run visual` and `npm test`. Reload an open tab to see new results.

Use `npm run analytics` to regenerate both indexes from existing reports. This reads finished run folders containing `summary.json` and `index.html`, plus optional trial scores from `score.json`. It uses `VIBIUM_REPORT_ROOT` or the default `reports` directory. Legacy logs without structured reports, evidence reviews and synthetic runs titled “Smoke verification” contribute no analytics. Archived summaries are the source of history. Removing them changes the next rebuild, including which observation counts as new.

## Reading the dashboard

- Dates use UTC. The 7, 30 and 90 day windows include today. Enter a custom date range for older runs.
- Select a bar to jump to the report rows. Hover or focus a bar for its execution time and value. Use **Trace** to clear other filters and show all observations matching that scenario. **Reset filters** restores the full history.
- Each execution links to its original HTML report. Findings link to plain-English Markdown and individual checks link to JSON evidence. Browsers may download Markdown files.
- Features are inferred from check names and sources. A missing viewport appears as Unspecified. Autonomous covers blind and Codex trials. A mixed run can contribute to multiple test types.
- Status describes the event at that point in history. Filtering preserves earlier context. Counts of findings represent events across runs. A scenario can be new once and recur multiple times.

## Metric definitions

| Metric            | Calculation                                                                                                                      |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Check pass rate   | Clean unseeded checks divided by clean and suspected unseeded checks. Setup issues and intentionally faulty trials are excluded. |
| False alarm rate  | False alarms divided by scored clean controls, including false alarms.                                                           |
| Seed detection    | Detected trials divided by detected and missed trials. Visual demo trials use the expected diagnosis.                            |
| New and recurring | First and subsequent observations of a scenario, counted once per execution. Reopened is recurring.                              |
| Visual findings   | Finding events from visual checks, including planted demos when selected.                                                        |
| Mean run time     | Average duration of complete matching runs, including setup.                                                                     |
| Frequent failures | Number of distinct executions where the scenario had a finding.                                                                  |

A dash means no eligible data. Independent browser replays support the original observation. Review items include interrupted checks and inconclusive evidence. Scores quantify the available fixtures only. A high pass rate can coexist with a failing exit code when a run detects planted defects.

## Verifying fixes

The dashboard matches observations by environment, target label, seed group, viewport and scenario. Local planted workflow variants share one identity per feature. Visual demos distinguish the named fault and viewport. Unexpected workflow findings use the source and normalized test name. Unexpected visual findings use the page and viewport source. Multiple symptoms in one such check may share a trace. Keep test names and target labels stable.

1. Set `VIBIUM_TARGET_ID` to a stable, non-sensitive identifier before recording the original failure. The reporter stores its hash. Use a distinct identifier for each environment.
2. Review the evidence and identify the exact regression check. Copy the latest `BUG-…` identifier from the defect filename.
3. For a dedicated rerun of that regression against the same target, set `VIBIUM_VERIFY` to that identifier. Clear it immediately after the run.
4. A successful run with a matching clean check records **Verified fixed**. A later failure of the scenario records **Reopened**. Older runs without target labels cannot certify fixes.

An initial finding is **New** or **Reproduced** if independently replayed. A repeated unresolved finding is **Open**. Passing a separate clean simulation or validating a generated candidate cannot close a planted defect.

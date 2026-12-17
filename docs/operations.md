# Configuration and reports

[Repository overview](../README.md)

## Deployed Sandbox Bank

Run `npm run center` from the repository root and open [the Command Center](http://127.0.0.1:4317/). Start with the read-only connection check. The [live commands and side effects](../README.md#live-commands-and-side-effects) use a fixed deployed host and ignore `TARGET_URL`. Allow up to five minutes for the service to start. A blocked run can still leave an account, payee or completed transaction. Review the last recorded check before repeating a write.

## Local simulations

Run all commands from the repository root after `npm ci`. The scripted simulations, visual checks and Codex exploration start their own loopback servers. They ignore the external bank URL. Chrome runs headless.

The local regression command runs payment and currency checks. Adding `-- --clean` excludes the deliberately faulty cases. The default regression command includes them to demonstrate a failure report.

## External end-to-end tests

Use a disposable instance of [Sandbox Bank](https://github.com/asaf-1/Agents-Sandbox) that you are authorized to test. Start that service separately. The fixture checks `GET /api/bank/health/ready` on the configured origin before opening the application. A failed readiness check is classified as a test issue.

The external test configuration reads an optional `.env` file in this repository. Use the following settings when the defaults need to change.

| Variable       | Default                     | Purpose                                         |
| -------------- | --------------------------- | ----------------------------------------------- |
| `TARGET_URL`   | `http://127.0.0.1:4173/app` | Application under test                          |
| `HEADLESS`     | `true`                      | Set to `false` to see the external test browser |
| `REPORT_DIR`   | `reports`                   | Per-test result blocks and run metadata         |
| `ARTIFACT_DIR` | `artifacts`                 | Per-test screenshots and artifacts              |

The bank suite runs sequentially. Each transfer test creates a test customer and moves simulated funds. For repeated executions, `npm run reliability` defaults to 20 attempts. Supply a smaller number with `npm run reliability -- 5`.

## Reading a report

Open the terminal's QA report link or `reports/history.html`. Reports are local files and need no web server.

| File within a run               | Contents                                                                            |
| ------------------------------- | ----------------------------------------------------------------------------------- |
| `index.html`                    | Dashboard with checks, findings and links to evidence                               |
| `summary.md` and `summary.json` | Human-readable summary and structured data                                          |
| `defects/*.md`                  | One document per distinct finding, including steps and expected and actual behavior |
| `evidence/`                     | Individual observations, available screenshots and visual comparisons               |
| `regressions/`                  | Generated candidate source snapshots and verification records, when applicable      |
| `score.json`                    | Case-level results for scored simulations                                           |

A **confirmed** finding matches a deliberately planted defect. A **suspected** finding needs review, for example a failed application assertion or an unexpected visual change. **Test issues** include failed readiness checks and browser errors. An incomplete run cannot establish that the application is defect-free.

To review existing scored runs together, use `npm run review -- RUN_FOLDER_1 RUN_FOLDER_2` with paths to directories containing compatible score files. This creates a new summary without replaying browser actions or invoking an AI agent.

## Troubleshooting

- If Chrome is unavailable, run `npx vibium setup browser`.
- If the local server cannot start, check whether local loopback connections are permitted.
- If an external bank check fails before any browser action, check the configured URL and readiness endpoint.
- If the CLI lacks the required Codex options, see [exploration setup](exploration.md).
- If screenshots differ after a Chrome update, review [visual references](visual-testing.md) before approving a replacement.

The dashboard filters selected sensitive values. Raw logs, transcripts and screenshots may contain test data. Keep them private unless they have been reviewed.

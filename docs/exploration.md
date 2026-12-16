# Exploration and regression candidates

[Repository overview](../README.md)

## Mission-driven exploration

This optional mode needs local QA guides and skills installed in the repository root. These private files are excluded from Git. The guided run below works without them. Both modes require a signed-in Codex CLI and use the account's allowance.

Preview a plan with `npm run mission -- "Explore transfers after reload"`. Execute the mission with the following command.

```sh
npm run mission:explore -- "Explore transfers after reload"
```

Select transfers, payments, currency or a combination. The runner recognizes workflow keywords and goals such as persistence and balance conservation. It sends selected guidance, normalized scope and synthetic page observations to Codex. Use only reviewed synthetic guidance.

Codex chooses the workflow order, proposes an action on each form and judges individual receipts. The runner uses the same approved action for a healthy case and a seeded case in random order. It independently checks the visible receipt after submission and reload. Each suspect result can be replayed once with fresh state.

Open the printed HTML report for screenshots and findings. The run folder contains `plan.json` for attempted actions and `score.json` for primary trials. Three workflows allow ten model decisions with a 90-second timeout each, up to 44 exploration actions and six separate candidate checks. Exit 1 requires review. The runner cannot discover new pages or execute arbitrary instructions.

## Guided Codex run

Run `npm run explore` with a Codex CLI that supports `exec --ignore-user-config` and a ChatGPT sign-in. The runner checks `VIBIUM_CODEX_BIN`, then `CODEX_APP_RUNTIME_CLI_PATH`, then the executable on the system path. Set the first variable to an absolute executable path if multiple versions are installed.

The runner starts a local server on a random loopback port. It presents each of three missions twice in randomized variant order. Codex receives the task and visible form information. It selects a field, value and button, then assesses the saved receipt in a separate session. The runner validates the selected controls and uses Vibium for all browser actions.

| Mission | Check |
| --- | --- |
| Transfer $25 from Checking to Savings | The two accounts retain their combined balance with no fee. |
| Schedule a $40 City Power payment | The saved payment retains the requested date of January 15, 2027. |
| Apply German currency formatting | EUR 1234.56 is displayed as 1.234,56 € without conversion. |

The explorer receives no variant labels. Its verdict is saved before scoring against the simulation. A flagged issue triggers another submission on fresh state. The dashboard counts the replay as an additional check. The score file counts the original six missions only.

The command allows up to 12 Codex decisions with a 90-second limit for each. It exits with a nonzero status on a missed defect, false alarm, failed reproduction, failed test verification or interrupted run. Exit 0 means the explorer correctly classified the exercise, which contains planted defects. These results describe guided tasks on three known forms.

## Generated tests

A reproduced detection creates a TypeScript proposal in [tests/candidates](../tests/candidates/). The [generator](../framework/regressions.mjs) uses a fixed template and independently specified business rules. It does not execute model-generated code. The candidate checks both the initial receipt and the result after reload.

The runner executes the same candidate against the faulty and clean variants. Verification requires an assertion failure with the exact observed and expected values on the faulty page and a passing test on the clean page. A timeout, a browser error or an unrelated assertion fails verification.

The dashboard links to the source snapshot and verification results. Unchanged candidates are reused. An edited file is preserved and requires review. Candidates are excluded from the default bank suite. With `VIBIUM_VARIANT` unset, this command runs the candidates on clean local pages without using Codex.

```sh
node --import tsx --test --test-concurrency=1 "tests/candidates/*.spec.ts"
```

## Manual comparisons

These commands support experiments with independent browser operators. They do not launch an agent. Keep the run terminal open. Supply the observations within 15 minutes. Use fresh contexts, provide each operator only the assigned URLs and task, and keep the implementation and scoring data private.

### Transfer hunt

1. Run `npm run hunt`. Give each operator one of the two printed URLs.
2. Ask each to read the balances, transfer $25 once, assess the result and check it again after reload. Limit each to 12 browser actions.
3. In the printed run directory, save the two JSON observations as `A.json` and `B.json`. Each must include `before`, `expected` and `after` arrays of integer cents in Checking and Savings order, a boolean `defect`, integer `calls`, a `steps` array and an `evidence` string.
4. The runner scores both observations, prints the dashboard path and closes the server.

### Scripted and blind benchmark

1. Run `npm run benchmark`. Wait for the scripted checks to complete.
2. Give each operator one ordered set of four URLs. Ask them to schedule the displayed payment for January 15, 2027 or apply German formatting according to the page. Check each receipt again after reload. Allow 12 browser calls per case.
3. Save `blind1.json` and `blind2.json` in the printed directory. Each file is an array in URL order. Each entry contains the exact receipt strings `observed` and `reloaded` without the heading, an `expected` string, a boolean `defect` and integer `calls`.
4. Review the automatic report. For a separate method comparison, run `node scripts/benchmark-summary.mjs RUN_FOLDER` with the completed run path. Timing covers the first page request through receipt reload. Browser operator calls are self-reported.

## MCP inventory and legacy runners

`node scripts/capabilities.mjs` lists tools advertised by the installed Vibium MCP server and writes `reports/capabilities.json`. Availability does not establish that each tool was exercised.

The legacy `npm run agent` suite uses Claude Code against the configured bank. The separate `scripts/baseline.mjs` experiment uses Claude Code on a local form. Both require a separate sign-in and consume subscription usage. Neither runs as part of the Codex, visual or scripted commands.

## Verify a saved mission finding

Copy the defect ID from a local mission exploration report. With the original report folder intact, run the following command using your own ID.

```sh
npm run mission:verify -- BUG-B9EC4A2621
```

Append the original run folder name, for example `explore-1797435021338`, to pin a specific observation. Otherwise the newest matching completed mission is used. This command supports transfer, payment and currency receipt findings from `mission:explore`. Other suites, arbitrary tickets and visual findings are outside this command's scope.

Vibium runs the approved form twice on fresh local cases using the saved input. The original and replayed receipts must match immediately after submission and after reload. Replay uses no model calls. The HTML report links to the source report, screenshots and JSON evidence. The Markdown summary includes expected and observed values. Run history includes verification runs. Analytics excludes these reruns to avoid double-counting.

| Outcome | Exit | Meaning |
| --- | --- | --- |
| Still reproducible | 1 | At least one valid attempt matched the original discrepancy. Review the counts for intermittent results. |
| Inconclusive | 2 | A different discrepancy appeared or the evidence cannot establish a fix. |
| Blocked | 2 | No comparable attempt was possible. Check the source run, case files and browser setup. |
| Verified fixed | 0 | Two clean attempts passed under the linked fix requirements. |

A fix requires an unseeded original finding, the same nonempty `VIBIUM_TARGET_ID` on both runs, `VIBIUM_VERIFY` set to the exact finding ID for the replay, and a changed local fixture fingerprint. The fingerprint covers the practice server and page source. Clear the verification flag after use. Older missions without a fingerprint can reproduce symptoms but cannot certify fixes. A planted defect can never receive a fixed verdict.

## Investigate saved evidence

Run `npm run mission:investigate -- RUN_ID` with a completed run folder name from `reports/`. The command reads the saved checks, verifies the first relevant check against its evidence and looks for an earlier comparable result. It prioritizes unexpected problems over intentional defects. The printed report includes the previous passing check, confidence, limitations, evidence links and a suggested next diagnostic.

For a Playwright JSON reporter export, put a sanitized copy named `sample.json` in `artifacts/imports/` and run `npm run mission:investigate -- --import sample.json`. Only simple filenames are accepted. Use synthetic or approved data. Suite order determines the first reported discrepancy. Parallel execution may have a different chronological order. The importer recognizes expected failures and retry recovery. It examines error text locally for classification and omits raw errors and attachments from the report. Test titles and project labels can appear in the output.

This is offline, rule-based triage. It makes no model calls, executes no imported instructions and never starts a test. A timeout alone has low diagnostic confidence. A successful analysis exits 0 even for a failed source test. Invalid inputs exit 2. The original run stays unchanged. Investigation reports appear in history and are excluded from execution metrics.

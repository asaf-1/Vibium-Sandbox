# Exploration and regression candidates

[Repository overview](../README.md)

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

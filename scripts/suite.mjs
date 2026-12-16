import { spawnSync } from "node:child_process";
import { begin, finish } from "../framework/reporting/report.mjs";

// The child keeps the original test arguments and exit code. Each worker publishes into one run.
const [suite, ...args] = process.argv.slice(2);
const dir = begin(suite, "Configured test target");
const child = spawnSync(process.execPath, ["--import", "tsx", ...args], {
  stdio: "inherit",
  env: { ...process.env, VIBIUM_QA_DIR: dir },
});
process.exitCode = child.status ?? 1;
finish(dir, process.exitCode);

import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { benchmark, markdown } from "../framework/mission-benchmark.mjs";
import {
  objective,
  readRound,
  saveBenchmark,
} from "../framework/benchmark-reports.mjs";
const ids = process.argv.slice(2);
if (!ids.length) {
  const child = spawnSync(
    process.execPath,
    ["scripts/explore.mjs", "--mission", objective],
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
  process.stdout.write(child.stdout ?? "");
  const id = child.stdout?.match(
    /^Mission report: .*[/\\](explore-\d+)\r?$/m,
  )?.[1];
  if (!id || child.status === null) throw Error("Mission could not finish.");
  ids.push(id);
  if (child.status !== 0) process.exitCode = 1;
}
const result = benchmark(ids.map((id) => readRound(id)));
const dir = saveBenchmark(result);
console.log(markdown(result), join(dir, "benchmark.md"));
if (
  result.runs.some((r) => r.status !== "Completed") ||
  result.total.inconclusive ||
  result.total.falseAlarms ||
  result.total.missed ||
  result.total.reproduced !== result.total.detected
)
  process.exitCode = 1;

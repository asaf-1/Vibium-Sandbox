import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { benchmark, markdown } from "../framework/mission-benchmark.mjs";

const ids = process.argv.slice(2);
if (!ids.length) {
  const child = spawnSync(
    process.execPath,
    [
      "scripts/explore.mjs",
      "--mission",
      "Explore transfers, payments and currency",
    ],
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
const result = benchmark(
  ids.map((id) => {
    if (!/^explore-\d+$/.test(id))
      throw Error("Supply local exploration IDs only.");
    const dir = resolve("reports", id);
    const read = (name) =>
      JSON.parse(readFileSync(join(dir, name + ".json"), "utf8"));
    return {
      id,
      plan: read("plan"),
      summary: read("summary"),
      scores: read("score"),
      usage: existsSync(join(dir, "usage.json")) ? read("usage") : null,
    };
  }),
);
const dir = resolve("reports", "mission-benchmark-" + Date.now());
mkdirSync(dir, { recursive: true });
writeFileSync(
  join(dir, "metrics.json"),
  JSON.stringify(result, null, 2) + "\n",
);
writeFileSync(join(dir, "benchmark.md"), markdown(result));
console.log(markdown(result), join(dir, "benchmark.md"));
if (
  result.runs.some((r) => r.status !== "Completed") ||
  result.total.inconclusive ||
  result.total.falseAlarms ||
  result.total.missed ||
  result.total.reproduced !== result.total.detected
)
  process.exitCode = 1;

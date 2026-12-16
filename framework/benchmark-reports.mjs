import {
  realpathSync,
  existsSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { benchmark, markdown } from "./mission-benchmark.mjs";

export const objective = "Explore transfers, payments and currency";
export function readRound(id, root = "reports") {
  if (!/^explore-\d+$/.test(id))
    throw Error("Supply local exploration IDs only.");
  const dir = resolve(root, id);
  const read = (name) => {
    const file = join(dir, name + ".json");
    if (realpathSync(file) !== file) throw Error("Invalid report path");
    return JSON.parse(readFileSync(file, "utf8"));
  };
  return {
    id,
    plan: read("plan"),
    summary: read("summary"),
    scores: read("score"),
    usage: existsSync(join(dir, "usage.json")) ? read("usage") : null,
  };
}
export function saveBenchmark(result) {
  const dir = resolve("reports", "mission-benchmark-" + Date.now());
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "metrics.json"),
    JSON.stringify(result, null, 2) + "\n",
  );
  writeFileSync(join(dir, "benchmark.md"), markdown(result));

  return dir;
}
export function dashboard(history, load = readRound) {
  const rounds = [],
    groups = new Map();
  for (const { id, title, date } of history) {
    if (title !== "Codex mission exploration" || !/^explore-\d+$/.test(id))
      continue;
    try {
      const run = load(id);
      if (
        run.id !== id ||
        typeof run.plan.fixtureBuild !== "string" ||
        !Number.isSafeInteger(run.plan.decisions) ||
        !Array.isArray(run.plan.actions)
      )
        continue;
      const result = benchmark([run]);
      rounds.push({ id, date, result });
      const group = groups.get(result.fixtureBuild) ?? [];
      group.push(run);
      groups.set(result.fixtureBuild, group);
    } catch {
      /* Single-workflow, incomplete and invalid rounds are ineligible. */
    }
  }
  return [
    ...rounds,
    ...Array.from(groups.values())
      .filter((g) => g.length > 1)
      .map((g) => ({ id: "group-" + g[0].id, result: benchmark(g) })),
  ];
}

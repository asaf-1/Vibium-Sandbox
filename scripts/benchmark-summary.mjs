import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";

// Summarize the pilot only after recorded observations have been scored.
const dir = resolve(process.argv[2]);
const load = (name) =>
  JSON.parse(readFileSync(resolve(dir, name + ".json"), "utf8"));
const rows = load("score");
assert.equal(rows.length, 16);
const lines = [
  "# Phase 5 · Scheduled bills and currency formatting",
  "",
  "Each method ran twice against fresh cases. Each round included one defective and one clean case per journey.",
  "",
  "| Method | Detected | Missed | False alarms | Clean | Inconclusive | Repeated findings | Actions | Median seconds |",
  "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
];
for (const mode of ["scripted", "blind"]) {
  const group = rows.filter((r) => r.mode === mode);
  assert.equal(group.length, 8);
  const repeated = [];
  for (const journey of ["bill", "currency"]) {
    const subset = group.filter((r) => r.journey === journey);
    for (const round of [1, 2])
      assert.deepEqual(
        subset
          .filter((r) => r.round === round)
          .map((r) => r.bug)
          .sort(),
        [false, true],
      );
    if (subset.filter((r) => r.bug).every((r) => r.score === "detected"))
      repeated.push(journey);
  }
  const times = group
    .map((r) => r.ms)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const median =
    times.length === 8
      ? ((times[3] + times[4]) / 2000).toFixed(3)
      : "incomplete";
  const counts = [
    "detected",
    "missed",
    "false alarm",
    "clean",
    "inconclusive",
  ].map((s) => group.filter((r) => r.score === s).length);
  lines.push(
    [
      mode,
      ...counts,
      repeated.length + "/2",
      group.reduce((a, b) => a + b.calls, 0),
      median,
    ].join(" | "),
  );
}
lines.push(
  "",
  "Actions count high-level UI operations for scripts and self-reported MCP calls for explorers. Timing starts at the first page request and ends at the first reload of the receipt. It excludes startup, final reading and report writing. These are different execution environments, so timings describe this run only.",
  "",
  "| Method | Round | Journey | Variant | Expected | Observed | Score | Actions | ms |",
  "|---|---:|---|---|---|---|---|---:|---:|",
);
for (const r of rows) {
  const f = load(r.mode + r.round)[r.case - 1];
  lines.push(
    [
      r.mode,
      r.round,
      r.journey,
      r.bug ? "planted" : "clean",
      f.expected,
      f.observed,
      r.score,
      r.calls,
      r.ms,
    ].join(" | "),
  );
}
writeFileSync(resolve(dir, "comparison.md"), lines.join("\n") + "\n");
console.log(lines.slice(0, 8).join("\n"));

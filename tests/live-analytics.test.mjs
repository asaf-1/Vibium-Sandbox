import { test } from "node:test";
import assert from "node:assert/strict";
import { liveAnalytics, median } from "../framework/bank/analytics.mjs";
import { environment, liveRun } from "../framework/bank/live-coverage.mjs";
import { command } from "../framework/center/missions.mjs";
test("separate benchmark and verification runs and never count blocks as passes", () => {
  const r = {
    workflow: "session",
    version: "1",
    passed: true,
    durationMs: 30,
    status: "Completed",
  };
  const result = liveAnalytics([
    r,
    { ...r, durationMs: 40 },
    { ...r, version: "2" },
    { ...r, status: "Blocked", passed: false },
    { ...r, verify: "BUG-0123456789" },
    { ...r, workflow: "liveBenchmark", samples: [5000, 100, 200] },
  ]);
  assert.equal(result.primary, 4);
  assert.equal(result.passed, 3);
  assert.equal(result.blocked, 1);
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].medianMs, 35);
  assert.equal(result.replays, 1);
  assert.equal(result.benchmarks[0].medianMs, 200);
  assert.equal(median([null, NaN, -2]), null);
});
test("readiness failure or missing timings block live benchmark scoring", () => {
  const source = "Vibium live benchmark";
  const r = {
    title: "Sandbox Bank readiness benchmark",
    environment,
    id: "qa-123-abcd1234",
    status: "Completed",
    exitCode: 0,
    checks: [1, 2, 3].map((n) => ({
      kind: "clean",
      source,
      detail: "elapsedMs=" + n,
    })),
    findings: [],
  };
  assert.ok(liveRun(r).passed);
  for (const check of [
    { source, kind: "issue" },
    { source, kind: "clean", detail: "missing" },
  ]) {
    const blocked = liveRun({ ...r, checks: [...r.checks.slice(0, 2), check] });
    assert.equal(blocked.status, "Blocked");
    assert.equal(liveAnalytics([blocked]).benchmarks[0].medianMs, null);
  }
  assert.equal(command({ mode: "liveBenchmark" }, {}).at(-1), "bank-benchmark");
  assert.throws(() => command({ mode: "liveBenchmark", url: "other" }, {}));
});

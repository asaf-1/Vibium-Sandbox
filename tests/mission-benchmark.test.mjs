import { test } from "node:test";
import assert from "node:assert/strict";
import { benchmark, markdown } from "../framework/mission-benchmark.mjs";

function sample(id = "explore-1") {
  return {
    id,
    summary: {
      id,
      title: "Codex mission exploration",
      started: "2026-01-01T00:00:00Z",
      finished: "2026-01-01T00:00:04Z",
    },
    plan: {
      fixtureBuild: "abc",
      scope: { journeys: ["transfer", "payment", "currency"] },
      status: "Completed",
      actions: [{}, {}],
      decisions: 1,
    },
    usage: [{ input: 100, cached: 20, output: 3 }],
    scores: ["transfer", "bill", "currency"].flatMap((journey) =>
      [false, true].map((bug) => ({
        ...(journey === "transfer"
          ? { variant: bug ? "planted" : "clean" }
          : { journey, bug }),
        finding: { defect: bug },
        score: bug ? "detected" : "clean",
        reproduced: bug,
      })),
    ),
  };
}
test("mission benchmark sums rounds without counting replays or adding cached input twice", () => {
  const result = benchmark([sample(), sample("explore-2")]);
  assert.deepEqual(result.total, {
    trials: 12,
    detected: 6,
    missed: 0,
    clean: 6,
    falseAlarms: 0,
    inconclusive: 0,
    reproduced: 6,
  });
  assert.equal(result.milliseconds, 8000);
  assert.deepEqual(result.tokens, { input: 200, cached: 40, output: 6 });
  assert.equal(result.workflows.payment.trials, 4);
  assert.match(markdown(result), /\.\.\/explore-2\/index.html/);
});
test("misses, false alarms, inconclusive cases and failed replays stay separate", () => {
  const r = sample();
  r.scores[0].finding.defect = true;
  r.scores[0].score = "false alarm";
  r.scores[1].finding.defect = false;
  r.scores[1].score = "missed";
  r.scores[2].score = "inconclusive";
  r.scores[3].reproduced = false;
  r.usage = null;
  const result = benchmark([r]);
  assert.deepEqual(result.total, {
    trials: 6,
    detected: 2,
    missed: 1,
    clean: 1,
    falseAlarms: 1,
    inconclusive: 1,
    reproduced: 1,
  });
  assert.match(markdown(result), /unavailable/);
});
test("rejects duplicate, interrupted, inconsistent and mixed-build evidence", () => {
  assert.throws(() => benchmark([sample(), sample()]));
  for (const change of [
    (r) => r.scores.pop(),
    (r) => (r.scores[0] = r.scores[1]),
    (r) => (r.scores[0].score = "missed"),
    (r) => (r.plan.fixtureBuild = "other"),
    (r) => (r.plan.status = "Interrupted"),
  ]) {
    const r = sample("explore-2");
    change(r);
    assert.throws(() => benchmark([sample(), r]));
  }
});

import { dashboard } from "../framework/benchmark-reports.mjs";
test("dashboard combines only compatible rounds and skips broken evidence", () => {
  const history = Array.from({ length: 6 }, (_, i) => ({
    id: "explore-" + i,
    title: "Codex mission exploration",
    date: "2026-12-16",
  }));
  const cards = dashboard(history, (id) => {
    const r = sample(id);
    if (id === "explore-2") r.plan.fixtureBuild = "new";
    if (id === "explore-3") r.plan.status = "Interrupted";
    if (id === "explore-4") throw Error("missing");
    if (id === "explore-5") r.scores.pop();
    return r;
  });
  assert.deepEqual(
    cards.map((c) => c.result.total.trials),
    [6, 6, 6, 12],
  );
  assert.deepEqual(
    cards.at(-1).result.runs.map((r) => r.id),
    ["explore-0", "explore-1"],
  );
  assert.deepEqual(dashboard([]), []);
});

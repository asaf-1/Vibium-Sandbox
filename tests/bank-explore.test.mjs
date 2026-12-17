import { test } from "node:test";
import assert from "node:assert/strict";
import { choose, unchanged } from "../framework/bank/explore.mjs";
import { command } from "../framework/center/missions.mjs";
test("exploration only allows fixed goals and no overrides", () => {
  for (const goal of ["limits", "drafts"])
    assert.deepEqual(command({ mode: "liveExplore", goal }, {}), [
      "liveExplore",
      "Sandbox Bank exploration",
      "",
      9,
      "bank-explore",
      goal,
    ]);
  for (const input of [
    {},
    { goal: "confirm" },
    { goal: "limits", amount: 1 },
    { goal: "drafts", url: "https://example.invalid" },
    { goal: "limits", script: "benchmark" },
  ])
    assert.throws(() => command({ mode: "liveExplore", ...input }, {}));
});
test("decisions cannot confirm, repeat a used amount or change the goal", () => {
  const ask = () => ({ amount: "decimal", interrupt: "back" });
  assert.deepEqual(choose(ask, "drafts", ["decimal"], []), ask());
  assert.throws(() => choose(ask, "drafts", ["zero"], []));
  assert.throws(() => choose(ask, "other", ["decimal"], []));
  assert.throws(() =>
    choose(
      () => ({ amount: "decimal", interrupt: "confirm" }),
      "limits",
      ["decimal"],
      [],
    ),
  );
});
test("a different customer or balance cannot pass a second tab check", () => {
  const a = { from: "a", to: "b", checking: 200, savings: 100, total: 300 };
  assert.ok(unchanged(a, { ...a }));
  assert.throws(() => unchanged(a, { ...a, to: "c" }));
  assert.equal(unchanged(a, { ...a, checking: 199, savings: 101 }), false);
});

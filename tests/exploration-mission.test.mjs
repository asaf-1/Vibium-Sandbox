import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { resolve, dirname } from "node:path";
import {
  explorationScope,
  prepareMission,
} from "../framework/exploration-mission.mjs";
import { expectedReceipt, receiptResult } from "../framework/bank/receipt.mjs";
import { missionScope } from "../framework/mission.mjs";
import { bankProfile } from "../framework/bank/profile.mjs";
function fixture(t) {
  mkdirSync("artifacts", { recursive: true });
  const dir = mkdtempSync(resolve("artifacts", "mission-check-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const file of [
    "runbooks/bank-overview.md",
    "runbooks/bank-exploration.md",
    ".agents/skills/exploratory-testing/SKILL.md",
    ".agents/skills/defect-reporting/SKILL.md",
  ]) {
    const p = resolve(dir, file);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, "Synthetic instructions.");
  }
  return dir;
}
const transfer = bankProfile.features.find(
  (f) => f.key === "transfer",
).expected;
const currency = bankProfile.features.find(
  (f) => f.key === "currency",
).expected;
test("only exploration is executable, with selected features and normalized goals", () => {
  assert.equal(missionScope("Explore transfers").executionEnabled, false);
  for (const text of [
    "Report transfers",
    "Verify a payment",
    "Investigate currency",
    "Explore transfers on https://example.invalid",
    "Explore transfers of $99",
  ])
    assert.throws(() => explorationScope(text));
  const scope = explorationScope("Explore transfer balances after refresh");
  assert.deepEqual(scope.focus, ["balance conservation", "persistence"]);
  assert.deepEqual(scope.journeys, ["transfer"]);
  assert.equal(scope.limits.maxActions, 16);
  assert.equal(scope.limits.decisions, 4);
});
test("validated decisions cannot revisit, expand scope or exceed action budgets", (t) => {
  const dir = fixture(t);
  const scope = explorationScope("Explore transfers and currency");
  const ask = () => ({ first: "currency", currency, transfer });
  const run = prepareMission(scope, ask, dir, dir);
  assert.deepEqual(run.remaining, ["transfer"]);
  assert.throws(() => run.next("payment"));
  const act = run.attempt("case-1");
  assert.throws(() => act("fill"));
  for (const action of ["open", "submit", "reload"]) act(action);
  assert.throws(() => act("reload"));
  for (let i = 0; i < 3; i++) run.attempt("repeat-" + i);
  assert.throws(() => run.attempt("extra"));
  run.next("transfer");
  assert.throws(() => run.next("currency"));
  assert.deepEqual(run.expected, transfer);
  for (let i = 1; i < scope.limits.decisions; i++) run.decide("test", {});
  assert.throws(() => run.decide("over", {}));
  run.reserveChecks();
  run.reserveChecks();
  assert.throws(() => run.reserveChecks());
  run.finish("Completed");
  assert.equal(
    JSON.parse(readFileSync(resolve(dir, "plan.json"))).actions.length,
    3,
  );
});
test("wrong starting workflow and wrong healthy expectations block before actions", (t) => {
  const dir = fixture(t);
  for (const answer of [
    { first: "currency", transfer },
    { first: "transfer", transfer: { ...transfer, totalCents: 60100 } },
  ]) {
    assert.throws(() =>
      prepareMission(
        explorationScope("Explore transfers"),
        () => answer,
        dir,
        dir,
      ),
    );
    const plan = JSON.parse(readFileSync(resolve(dir, "plan.json")));
    assert.equal(plan.status, "Blocked");
    assert.deepEqual(plan.actions, []);
  }
});
test("replays require the same incorrect visible outcome at both checkpoints", () => {
  const expected = expectedReceipt("transfer", transfer);
  const ok = { observed: expected, reloaded: expected };
  const changed = { ...ok, reloaded: expected.replace("125.00", "126.00") };
  assert.equal(receiptResult(expected, ok, ok).reproduced, false);
  assert.equal(receiptResult(expected, changed).mismatch, true);
  assert.equal(receiptResult(expected, changed, ok).reproduced, false);
  assert.equal(
    receiptResult(expected, changed, { ...changed }).reproduced,
    true,
  );
});

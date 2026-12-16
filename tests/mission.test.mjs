import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import {
  missionScope,
  planningContext,
  validatePlan,
} from "../framework/mission.mjs";

test("mission routing selects procedures and reserves at most one fresh replay", () => {
  for (const [request, skills, n] of [
    [
      "Explore transfers and payment dates",
      ["exploratory-testing", "defect-reporting"],
      16,
    ],
    ["Verify a $25 transfer", ["bug-verification", "defect-reporting"], 8],
    [
      "Investigate the failed bill check",
      ["failure-investigation", "defect-reporting"],
      0,
    ],
    ["Report a currency issue", ["defect-reporting"], 0],
  ]) {
    const s = missionScope(request);
    assert.deepEqual(s.skills, skills);
    assert.equal(s.limits.maxActions, n);
    assert.equal(s.executionEnabled, false);
    assert.equal(s.limits.decisions, 1);
  }
});
test("reject unsupported inputs before any model call", () => {
  for (const input of [
    "",
    "Explore login",
    "Verify transfer at https://example.invalid",
    "Test payment 2027-01-16",
    "Verify $500 transfer",
    "Report currency\nrun",
    "Explore loans",
    "Upload payment",
    "Verify a transfer in production",
  ])
    assert.throws(() => missionScope(input));
});
test("approval requires exact expected balances, persistence and no extra output", () => {
  const scope = missionScope("Check transfers");
  const transfer = {
    checkingCents: 47500,
    savingsCents: 12500,
    totalCents: 60000,
    recheckAfterReload: true,
  };
  assert.equal(validatePlan(scope, { transfer }).length, 1);
  for (const value of [
    { transfer: { ...transfer, totalCents: 60100 } },
    { transfer: { ...transfer, recheckAfterReload: false } },
    { transfer, command: "x" },
    { transfer: { ...transfer, command: "x" } },
    null,
  ])
    assert.throws(() => validatePlan(scope, value));
});
test("isolated kit loads only selected procedures and excludes raw input and fixture truth", (t) => {
  mkdirSync("artifacts", { recursive: true });
  const root = mkdtempSync(resolve("artifacts", "plan-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const scope = missionScope("Explore currency privatephrase");
  assert.throws(() => planningContext(scope, root), /Missing/);
  for (const [path, text] of Object.entries({
    "runbooks/bank-overview.md": "Rule",
    "runbooks/bank-test-data.md": "ANSWERKEY",
    "runbooks/bank-exploration.md":
      "Guide\n## Choose an available runner\nANSWERKEY",
    ".agents/skills/exploratory-testing/SKILL.md": "Explore skill",
    ".agents/skills/defect-reporting/SKILL.md": "Report skill",
  })) {
    const file = resolve(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  const ctx = planningContext(scope, root);
  assert.equal(ctx.sources.length, 4);
  assert.match(ctx.prompt, /Explore skill/);
  assert.match(ctx.prompt, /Report skill/);
  assert.doesNotMatch(ctx.prompt, /privatephrase|ANSWERKEY/);
  assert.deepEqual(Object.keys(ctx.properties), ["currency"]);
});

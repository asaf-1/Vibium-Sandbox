import test from "node:test";
import assert from "node:assert/strict";
import { createPlanner } from "../framework/planner.mjs";
import { bankProfile } from "../framework/bank/profile.mjs";
import { controls, submitForm } from "../framework/bank/controls.mjs";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { resolve, dirname } from "node:path";

// Temporary example. No loans workflow exists in the sandbox.
const example = {
  key: "loans",
  id: "LND-001",
  aliases: ["loans"],
  inputs: ["1000"],
  expected: { minimumCents: 100000 },
  actions: ["open"],
  guide: "runbooks/loans.md",
};
const withFeature = (f) =>
  createPlanner({ ...bankProfile, features: [...bankProfile.features, f] });

test("an extra feature can route, load guidance and validate without changing the engine", (t) => {
  const engine = withFeature(example);
  const scope = engine.missionScope("Report loans");
  assert.deepEqual(scope.featureIds, ["LND-001"]);
  assert.equal(scope.executionEnabled, false);
  mkdirSync("artifacts", { recursive: true });
  const root = mkdtempSync(resolve("artifacts", "module-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const file of [
    "runbooks/bank-overview.md",
    "runbooks/loans.md",
    ".agents/skills/defect-reporting/SKILL.md",
  ]) {
    const path = resolve(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(
      path,
      file === "runbooks/loans.md" ? "Test minimum 1000" : "General guidance",
    );
  }
  const ctx = engine.planningContext(scope, root);
  assert.match(ctx.prompt, /Test minimum 1000/);
  assert.doesNotMatch(ctx.prompt, /100000/);
  assert.deepEqual(Object.keys(ctx.properties), ["loans"]);
  assert.doesNotMatch(
    engine.planningContext(engine.missionScope("Report transfers"), root)
      .prompt,
    /Test minimum/,
  );
  assert.equal(
    engine.validatePlan(scope, { loans: example.expected })[0].featureId,
    example.id,
  );
  assert.throws(() =>
    engine.validatePlan(scope, { loans: { minimumCents: 1 } }),
  );
  assert.throws(() => createPlanner(bankProfile).missionScope("Report loans"));
});
test("registration rejects conflicts and unsupported operations", () => {
  for (const conflict of [
    { key: "transfer" },
    { id: "PAY-001" },
    { aliases: ["currency"] },
    { actions: ["navigateElsewhere"] },
    { expected: { unsafe: {} } },
  ])
    assert.throws(() => withFeature({ ...example, ...conflict }));
});
test("browser form values are restricted to their own workflow", async () => {
  const c = controls.transfer;
  const visible = { fields: [c.field], buttons: [c.button] };
  const plan = {
    field: c.field,
    button: c.button,
    expected: "balances change",
    value: "25",
  };
  for (const change of [
    { value: "2027-01-15" },
    { button: "Submit" },
    { field: "Other" },
  ])
    await assert.rejects(
      submitForm(null, c, visible, { ...plan, ...change }),
      /approved local form/,
    );
  for (const f of bankProfile.features) {
    const form = controls[f.key];
    assert.ok(form.values.every((v) => !v || f.inputs.includes(v)));
    assert.equal(f.actions.includes("fill"), Boolean(form.field));
  }
});

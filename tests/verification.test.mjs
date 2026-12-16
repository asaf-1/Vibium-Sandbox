import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadFinding, verdict } from "../framework/verification.mjs";
import { bankProfile } from "../framework/bank/profile.mjs";
import { controls } from "../framework/bank/controls.mjs";
import { timeline } from "../framework/reporting/analytics.mjs";
const bug = "BUG-123456789A";
const ok = { observed: "good", reloaded: "good" };
const original = { observed: "good", reloaded: "bad" };
const blocked = { blocked: true };
const finding = {
  original,
  expected: "good",
  seeded: false,
  target: "test",
  build: "a".repeat(64),
  bug,
};
const current = { target: "test", build: "b".repeat(64), verify: bug };
test("replays distinguish intermittent, different and blocked symptoms", () => {
  const run = (attempts) => verdict(finding, attempts, current);
  assert.equal(run([original, original]).matches, 2);
  assert.match(run([original, ok]).reason, /intermittent/);
  assert.equal(run([original, blocked]).status, "Still reproducible");
  assert.equal(run([blocked, blocked]).status, "Blocked");
  assert.equal(run([ok, blocked]).status, "Inconclusive");
  assert.equal(
    run([ok, { observed: "bad", reloaded: "good" }]).status,
    "Inconclusive",
  );
});
test("a fix requires a changed build, explicit linkage, same target and two good unseeded trials", () => {
  assert.equal(verdict(finding, [ok, ok], current).status, "Verified fixed");
  for (const change of [
    { seeded: true },
    { build: undefined },
    { build: current.build },
    { target: "other" },
    { bug: "BUG-0000000000" },
  ]) {
    assert.equal(
      verdict({ ...finding, ...change }, [ok, ok], current).status,
      "Inconclusive",
    );
  }
});
test("local saved evidence must agree with the selected form, observation and rule", (t) => {
  mkdirSync("artifacts", { recursive: true });
  const root = mkdtempSync(resolve("artifacts", "verification-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const id = "explore-100",
    dir = resolve(root, id);
  mkdirSync(dir);
  const write = (name, obj) =>
    writeFileSync(resolve(dir, name + ".json"), JSON.stringify(obj));
  writeFileSync(resolve(dir, "index.html"), "");
  const feature = bankProfile.features.find((f) => f.key === "currency");
  write("summary", {
    id,
    title: "Codex mission exploration",
    finished: "done",
    findings: [{ id: bug }],
    checks: [
      {
        finding: bug,
        source: "Codex · round 1 · case 1 · detected",
        seeded: true,
      },
    ],
  });
  write("score", [{ journey: "currency", case: 1, bug: true }]);
  write("plan", {
    plan: [
      {
        journey: "currency",
        featureId: feature.id,
        expected: feature.expected,
      },
    ],
  });
  const observation = {
    before: { page: "Display preferences" },
    observed: "1,234.56 €",
    reloaded: "1,234.56 €",
  };
  const plan = { field: "", value: "", button: controls.currency.button };
  write("case-1-observation", observation);
  write("case-1", { ...observation, plan });
  assert.equal(loadFinding(root, bug).key, "currency");
  assert.throws(() => loadFinding(root, bug, "../other"));
  assert.throws(() => loadFinding(root, "BUG-0000000000"));
  write("case-1", { ...observation, plan: { ...plan, button: "Other" } });
  assert.throws(() => loadFinding(root, bug, id), /evidence/);
  write("case-1", { ...observation, plan, reloaded: "different" });
  assert.throws(() => loadFinding(root, bug, id), /evidence/);
  write("plan", { plan: [] });
  assert.throws(() => loadFinding(root, bug, id), /rule/);
});
test("verification replays never increase the primary exploration statistics", () => {
  assert.deepEqual(
    timeline([{ verification: { status: "Still reproducible" } }], "reports"),
    [],
  );
});

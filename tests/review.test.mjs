import { test } from "node:test";
import assert from "node:assert/strict";
import { lifecycle } from "../framework/reporting/lifecycle.mjs";
import { contract, coverage } from "../framework/bank/coverage.mjs";
const bug = "BUG-ABC1234567";
function observation(n, planted = false) {
  return {
    id: "qa-test-" + n,
    started: "2026-12-01T00:00:0" + n + "Z",
    finished: "2026-12-01T00:00:09Z",
    target: "local",
    environment: "Local simulation",
    title: "Transfer",
    exitCode: 1,
    findings: [
      {
        id: bug,
        kind: planted ? "confirmed" : "suspected",
        title: "Transfer discrepancy",
      },
    ],
    checks: [
      {
        name: "Transfer discrepancy",
        source: "form",
        kind: planted ? "confirmed" : "suspected",
        finding: bug,
      },
      { name: "Replay", source: "independent browser replay", finding: bug },
    ],
  };
}
function fixed(n) {
  return {
    ...observation(n),
    verify: bug,
    exitCode: 0,
    findings: [],
    checks: [],
    verification: {
      run: "qa-test-" + (n - 1),
      bug,
      status: "Verified fixed",
      valid: 2,
      blocked: 0,
      matches: 0,
      seeded: false,
      originalBuild: "a".repeat(64),
      build: "b".repeat(64),
    },
  };
}
test("lifecycle counts runs once and reopens a verified defect", () => {
  const events = [observation(4), fixed(3), observation(1), observation(2)];
  const [d] = lifecycle(events);
  assert.equal(d.count, 3);
  assert.deepEqual(
    d.events.map((e) => e.state),
    ["New", "Recurring", "Fixed", "Reopened"],
  );
});
test("a missing, mismatched, stale, blocked or planted observation cannot close a defect", () => {
  for (const change of [
    (r) => (r.target = "other"),
    (r) => (r.verification.valid = 1),
    (r) => (r.verification.blocked = 1),
    (r) => (r.verification.build = "a".repeat(64)),
    (r) => (r.verification.status = "Blocked"),
    (r) => (r.verification.run = "unknown"),
  ]) {
    const check = fixed(2);
    change(check);
    assert.equal(lifecycle([observation(1), check])[0].state, "New");
  }
  assert.equal(lifecycle([observation(1, true), fixed(2)])[0].state, "New");
  assert.equal(
    lifecycle([
      observation(1),
      observation(3),
      { ...fixed(2), started: observation(4).started },
    ])[0].state,
    "Recurring",
  );
});
test("linked regression evidence closes only the matching unseeded target", () => {
  const check = {
    ...observation(2),
    findings: [],
    checks: [{ kind: "clean", name: "Transfer discrepancy", source: "form" }],
    exitCode: 0,
  };
  assert.equal(lifecycle([observation(1), check])[0].state, "New");
  check.verify = bug;
  assert.equal(lifecycle([observation(1), check])[0].state, "Fixed");
});
const text =
  "Version: 2.1\nDate: 2026-12-16\n\n| Feature ID | Revision | Notes |\n| --- | --- | --- |\n| TRF-001 | 2 | discard me |\n| PAY-001 | 1 | discard me |\n| NEW-999 | 1 | discard me |";
test("contract provides IDs only and never creates executable unknown missions", () => {
  const c = coverage(
    new Map([
      ["TRF-001", "explore-1"],
      ["CUR-001", "explore-1"],
    ]),
    { status: "Loaded", ...contract(text) },
  );
  assert.deepEqual(
    c.rows.map((r) => r.status),
    ["Revision changed", "Missing local coverage", "Unlisted", "New feature"],
  );
  assert.equal(c.rows[0].draft, "Explore transfer after reload");
  assert.equal(c.rows[3].draft, undefined);
  assert.ok(c.rows[3].plan.length);
  assert.ok(!JSON.stringify(c).includes("discard me"));
});
test("reject malformed inventories, bad dates and duplicates", () => {
  for (const invalid of [
    "",
    text.replace("2026-12-16", "2026-02-30"),
    text.replace("TRF-001", "PAY-001"),
    text.replace("2 | discard", "bad | discard"),
  ])
    assert.throws(() => contract(invalid));
});
test("missing contract keeps local inventory and generates local drafts from registered workflows", () => {
  const plans = coverage(new Map(), { status: "Missing" });
  assert.equal(plans.rows.length, 3);
  assert.ok(plans.rows.every((r) => r.draft && r.plan.length === 3));
});

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { testedFeatures } from "../framework/bank/coverage.mjs";
test("coverage requires current, matched local evidence from both primary cases", (t) => {
  mkdirSync("reports", { recursive: true });
  const root = mkdtempSync(resolve("reports", "coverage-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const id = "explore-123";
  mkdirSync(resolve(root, id, "evidence"), { recursive: true });
  const write = (path, value) =>
    writeFileSync(resolve(root, id, path), JSON.stringify(value));
  const checks = ["detected", "clean"].map((score, i) => ({
    source: "input " + i,
    score,
    evidence: "evidence/00" + i + ".json",
  }));
  const run = { id, title: "Codex mission exploration", checks, exitCode: 0 };
  write("summary.json", run);
  write("plan.json", {
    order: ["payment"],
    fixtureBuild: "current",
    status: "Completed",
    plan: [{ journey: "payment", featureId: "PAY-001" }],
  });
  const scores = checks.map(({ score }) => ({ score, journey: "bill" }));
  write("score.json", scores);
  write(checks[0].evidence, checks[0]);
  const covered = () => testedFeatures([run], "current", root);
  assert.equal(covered().size, 0);
  write(checks[1].evidence, checks[1]);
  assert.equal(covered().get("PAY-001"), id);
  assert.equal(testedFeatures([run], "other", root).size, 0);
  write(
    "score.json",
    scores.map((s) => ({ ...s, journey: "currency" })),
  );
  assert.equal(covered().size, 0);
});

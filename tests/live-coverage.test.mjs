import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import {
  environment,
  liveRun,
  liveCoverage,
  inventory,
} from "../framework/bank/live-coverage.mjs";
test("live coverage rejects simulated, seeded, unknown and incomplete passing evidence", () => {
  const check = { source: "Read-only Vibium browser", kind: "clean" };
  const run = {
    environment,
    id: "qa-123-abcdef01",
    title: "Sandbox Bank connection",
    status: "Completed",
    exitCode: 0,
    checks: [check, check],
    findings: [],
  };
  for (const change of [
    { environment: "Local simulation" },
    { title: "Unknown" },
    { checks: [{ ...check, seeded: true }] },
    { checks: [{ ...check, source: "Local" }] },
    { findings: [{ kind: "confirmed" }] },
  ])
    assert.equal(liveRun({ ...run, ...change }), null);
  const blocked = liveRun({ ...run, checks: [check] });
  assert.equal(blocked.status, "Blocked");
  const { rows } = liveCoverage([blocked, liveRun(run)], { status: "Missing" });
  assert.equal(rows[0].passed, 1);
  assert.equal(rows[0].runs, 2);
  assert.equal(rows[0].status, "Blocked");
  assert.equal(rows[1].status, "Untested");
  assert.equal(rows[1].mapped, null);
});
test("inventory requires unique test IDs and explicit mappings, independent of executions", (t) => {
  const cwd = process.cwd();
  mkdirSync("artifacts", { recursive: true });
  const tmp = mkdtempSync(resolve("artifacts", "inventory-test-"));
  process.chdir(tmp);
  t.after(() => {
    process.chdir(cwd);
    rmSync(tmp, { recursive: true, force: true });
  });
  mkdirSync("artifacts/imports", { recursive: true });
  const save = (tests) =>
    writeFileSync(
      "artifacts/imports/bank-inventory.json",
      JSON.stringify({ date: "2026-12-17", tests }),
    );
  const tests = Array.from({ length: 850 }, (_, i) => ({
    id: String(i),
    workflow: i ? "transfer" : "unmapped",
  }));
  save(tests);
  const { bank, rows } = liveCoverage([]);
  assert.equal(bank.total, 850);
  assert.equal(bank.counts.unmapped, 1);
  assert.equal(rows[2].mapped, 849);
  assert.equal(rows[2].runs, 0);
  writeFileSync(
    "artifacts/imports/bank-inventory.previous.json",
    JSON.stringify({
      date: "2026-12-16",
      tests: [
        { id: "0", workflow: "bank" },
        { id: "old", workflow: "transfer" },
      ],
    }),
  );
  assert.deepEqual(inventory().changes, {
    from: "2026-12-16",
    added: 849,
    removed: 1,
    remapped: 1,
    newUnmapped: 1,
  });
  assert.ok(!JSON.stringify(inventory()).includes('"old"'));
  save([...tests, tests[0]]);
  assert.equal(inventory().status, "Invalid");
  save([{ id: "x", workflow: "typo" }]);
  assert.equal(inventory().status, "Invalid");
});

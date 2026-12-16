import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { resolve } from "node:path";
import {
  diagnose,
  investigate,
  investigateImport,
} from "../framework/investigation.mjs";
import { timeline } from "../framework/reporting/analytics.mjs";

function fixture(t) {
  mkdirSync("artifacts", { recursive: true });
  const root = mkdtempSync(resolve("artifacts", "investigation-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
const pass = { name: "control", kind: "clean" };
const planted = { name: "Missing control", kind: "confirmed" };
test("first unexplained failure takes precedence over expected negatives", () => {
  const r = diagnose({
    checks: [
      pass,
      planted,
      {
        name: "Interrupted",
        kind: "issue",
        actual: "Screenshot dimensions changed.",
      },
    ],
  });
  assert.equal(r.position, 3);
  assert.equal(r.lastPass, "control");
  assert.equal(r.planted, 1);
  assert.equal(r.category, "environment");
  assert.equal(diagnose({ checks: [planted] }).category, "planted");
  assert.equal(diagnose({ checks: [pass] }).category, "clean");
  assert.equal(diagnose({ checks: [pass], exitCode: 1 }).category, "unknown");
});
test("causes stay provisional and verification is classified separately", () => {
  for (const [actual, category] of [
    ["timeout waiting for locator", "timing"],
    ["bad test data", "fixture"],
    ["locator ambiguous", "automation"],
    ["ECONNREFUSED", "environment"],
    ["other", "unknown"],
  ]) {
    const result = diagnose({ checks: [{ kind: "issue", actual }] });
    assert.equal(result.category, category);
    if (category === "timing") assert.equal(result.confidence, "Low");
  }
  assert.equal(
    diagnose({ checks: [{ kind: "suspected", name: "balance mismatch" }] })
      .category,
    "product",
  );
  assert.equal(
    diagnose({ checks: [{ ...planted, score: "missed" }] }).category,
    "scoring",
  );
  assert.equal(
    diagnose({
      verification: { status: "Still reproducible" },
      checks: [{ kind: "issue", name: "Original symptom reproduced" }],
    }).category,
    "reproduced",
  );
  assert.deepEqual(timeline([{ investigation: {} }], "reports"), []);
});
test("local analysis is read only and detects missing or inconsistent evidence", (t) => {
  const root = fixture(t),
    id = "qa-123",
    dir = resolve(root, id);
  mkdirSync(resolve(dir, "evidence"), { recursive: true });
  const c = {
    name: "check",
    kind: "suspected",
    expected: "correct",
    actual: "wrong",
    evidence: "evidence/001.json",
  };
  const source = JSON.stringify({ id, checks: [c], finished: "done" });
  writeFileSync(resolve(dir, "summary.json"), source);
  assert.equal(investigate(root, id).category, "unknown");
  writeFileSync(resolve(dir, c.evidence), "{}");
  assert.equal(investigate(root, id).category, "unknown");
  writeFileSync(resolve(dir, c.evidence), JSON.stringify(c));
  assert.equal(investigate(root, id).category, "product");
  assert.equal(readFileSync(resolve(dir, "summary.json"), "utf8"), source);
  assert.throws(() => investigate(root, "../qa-123"));
  assert.throws(() => investigateImport(root, "../test.json"));
});
test("imported cases respect expected failures, retries and raw log privacy", (t) => {
  const root = fixture(t);
  const failed = {
    status: "failed",
    error: { message: "locator token=PRIVATE" },
    attachments: [{ path: "../private.txt" }],
  };
  const run = (tests) => {
    writeFileSync(
      resolve(root, "sample.json"),
      JSON.stringify({
        suites: [{ suites: [{ specs: [{ title: "check", tests }] }] }],
      }),
    );
    return investigateImport(root, "sample.json");
  };
  const expected = { expectedStatus: "failed", results: [failed] },
    retry = { results: [failed, { status: "passed" }] };
  assert.equal(run([expected]).category, "clean");
  assert.equal(run([retry]).retries, 1);
  const result = run([expected, retry, { results: [{ status: "timedOut" }] }]);
  assert.equal(result.category, "timing");
  assert.equal(result.position, 3);
  assert.doesNotMatch(JSON.stringify(run([retry])), /PRIVATE|private.txt/);
  assert.throws(() => run([{ results: [{ status: "skipped" }] }]));
});

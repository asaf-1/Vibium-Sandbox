import { test } from "node:test";
import assert from "node:assert/strict";
import {
  rmSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { generate, saveCandidate, matches } from "../framework/regressions.mjs";

const row = {
  journey: "currency",
  score: "detected",
  reproduced: true,
  finding: { defect: true },
  receipt: "1,234.56 €",
};
const plan = { field: "", value: "", button: "Apply German format" };
const spec = generate(row, plan);

test("only reproduced detections create candidates", () => {
  for (const score of ["clean", "missed", "false alarm", "inconclusive"])
    assert.equal(generate({ ...row, score }, plan), null);
  assert.equal(generate({ ...row, reproduced: false }, plan), null);
  assert.equal(generate({ ...row, finding: { defect: false } }, plan), null);
  assert.throws(
    () => generate({ ...row, receipt: "1.234,56 €" }, plan),
    /No receipt difference/,
  );
});

test("only known actions and independent expectations enter the generated source", () => {
  assert.throws(
    () => generate({ ...row, journey: "../other" }, plan),
    /Unsupported/,
  );
  assert.throws(
    () => generate(row, { ...plan, button: "Unexpected action" }),
    /Unrecognized/,
  );
  const generated = generate(
    { ...row, receipt: "untrusted receipt" },
    { ...plan, expected: "untrusted prediction" },
  );
  assert.equal(generated.source, spec.source);
  assert.ok(spec.source.includes("1.234,56 €"));
  assert.ok(!spec.source.includes(row.receipt));
});

test("revisiting an edited proposal never overwrites it", (t) => {
  mkdirSync("reports", { recursive: true });
  const dir = mkdtempSync("reports/candidate-check-");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = saveCandidate(dir, spec);
  assert.equal(saveCandidate(dir, spec), path);
  writeFileSync(path, "// review in progress");
  assert.throws(() => saveCandidate(dir, spec), /existing edits/);
  assert.equal(readFileSync(path, "utf8"), "// review in progress");
});

test("a crash, unrelated mismatch or skipped test cannot verify a candidate", () => {
  const fail = {
    name: spec.title,
    type: "test:fail",
    code: "ERR_ASSERTION",
    expected: [spec.expected, spec.expected],
    actual: [row.receipt, row.receipt],
  };
  const pass = { name: spec.title, type: "test:pass" };
  assert.equal(matches(spec, "faulty", 1, [fail]), true);
  assert.equal(matches(spec, "clean", 0, [pass]), true);
  for (const result of [
    { code: "TIMEOUT" },
    { actual: ["different", row.receipt] },
    { expected: [] },
    { name: "other" },
    { skipped: true },
  ]) {
    assert.equal(matches(spec, "faulty", 1, [{ ...fail, ...result }]), false);
  }
  assert.equal(matches(spec, "faulty", 1, []), false);
  assert.equal(matches(spec, "clean", 0, [{ ...pass, skipped: true }]), false);
  assert.equal(matches(spec, "faulty", 0, [pass]), false);
});

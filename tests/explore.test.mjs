import { test } from "node:test";
import assert from "node:assert/strict";
import {
  receiptPage,
  transferPage,
  saveReceipt,
} from "../framework/practice.mjs";
import { simulation } from "../framework/reporting/simulation.mjs";

// Visible starting state must not leak variant assignment.
test("clean and planted simulations start with identical UI", () => {
  for (const journey of ["bill", "currency"]) {
    const clean = { journey, bug: false },
      planted = { journey, bug: true };
    assert.equal(receiptPage(clean), receiptPage(planted));
    for (const c of [clean, planted])
      assert.equal(saveReceipt(c, "due=2027-01-15"), true);
    assert.notEqual(receiptPage(clean), receiptPage(planted));
  }
  assert.equal(
    transferPage({ events: [], extra: 0 }),
    transferPage({ events: [], extra: 100 }),
  );
});
test("a wrong date action is rejected before rendering a receipt", () => {
  const c = { journey: "bill", bug: false };
  assert.equal(saveReceipt(c, "due=2027-01-16"), false);
  assert.equal(c.receipt, undefined);
});
test("a flagged clean control is a test issue, not a product defect", () => {
  const result = simulation({
    journey: "currency",
    score: "false alarm",
    receipt: "1.234,56 €",
    mode: "Codex",
    round: 1,
    case: 1,
  });
  assert.equal(result.kind, "issue");
});

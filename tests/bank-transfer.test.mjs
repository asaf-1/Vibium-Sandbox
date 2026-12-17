import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cents,
  reconciled,
  snapshot,
  validReview,
} from "../framework/bank/transfer.mjs";
import { command } from "../framework/center/missions.mjs";
test("transfer command accepts no overrides", () => {
  assert.deepEqual(command({ mode: "transfer" }, {}), [
    "transfer",
    "Sandbox Bank own-account transfer",
    "",
    9,
    "bank-transfer",
  ]);
  for (const key of ["url", "amount", "from", "to", "email", "repeat"])
    assert.throws(() => command({ mode: "transfer", [key]: "other" }, {}));
});
test("parse only unambiguous dollar amounts", () => {
  assert.equal(cents("$1,234.56"), 123456);
  for (const v of ["1", "-$1.00", "$1.001", "$1,2.00", "$1.00 $2.00"])
    assert.throws(() => cents(v));
});
test("require distinct accounts and exactly offsetting changes", () => {
  const a = { id: "a", name: "Checking", balance: "$10.00" },
    b = { id: "b", name: "Savings", balance: "$1.00" };
  const before = snapshot([a, b], "$11.00");
  const after = { ...before, checking: 900, savings: 200 };
  assert.ok(reconciled(before, after));
  for (const key of ["checking", "savings", "total"])
    assert.equal(
      reconciled(before, { ...after, [key]: after[key] + 1 }),
      false,
    );
  assert.throws(() => reconciled(before, { ...after, to: "other" }));
  for (const cards of [[a], [a, a, b], [a, { ...b, id: "a" }]])
    assert.throws(() => snapshot(cards, "$11.00"));
});

test("stop before confirmation if review is unclear or adds a fee", () => {
  const text = "From\nChecking\nTo\nSavings\nQA123\nFee $0.00";
  assert.ok(validReview(100, text, "QA123"));
  assert.ok(!validReview(200, text, "QA123"));
  for (const change of ["From", "To", "Checking", "Savings", "QA123", "$0.00"])
    assert.ok(!validReview(100, text.replace(change, "other"), "QA123"));
  assert.ok(!validReview(100, text + "\nFee $1.00", "QA123"));
});

import { journalMatches } from "../framework/bank/transfer.mjs";
test("one transfer produces a matching pair of signed activity entries", () => {
  const debit = "Checking Transfer to PB-# (Transfer out) -$1.00";
  const credit = "Savings Transfer from PB-# (Transfer in) +$1.00";
  assert.ok(journalMatches([credit, debit]));
  for (const rows of [
    [debit],
    [debit, credit, credit],
    [credit, credit],
    [debit, credit.replace("+", "-")],
    [credit, debit.replace("1.00", "11.00")],
  ])
    assert.equal(journalMatches(rows), false);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  probes,
  branch,
  evaluateInput,
} from "../framework/bank/edge-cases.mjs";
test("input exploration chooses distinct follow-ups and stays on the original form", () => {
  assert.equal(probes.length, 6);
  for (const probe of probes) {
    const a = branch(probe, true),
      b = branch(probe, false);
    assert.equal(a.journey, probe[0]);
    assert.equal(b.journey, probe[0]);
    assert.equal(new Set([probe[1], a.value, b.value]).size, 3);
  }
});
test("browser errors are not a correction form and navigation failures are inconclusive", () => {
  const input = { journey: "payment", value: "2027-02-29", valid: false };
  const result = { status: 400, feedback: "HTTP ERROR 400", editable: false };
  assert.equal(evaluateInput(input, result).kind, "suspected");
  assert.equal(
    evaluateInput(input, {
      ...result,
      feedback: "Choose a real date",
      editable: true,
    }).kind,
    "clean",
  );
  assert.throws(() => evaluateInput(input, { status: 503 }));
  assert.throws(() => evaluateInput(input, { status: 200 }));
});
test("unexpected acceptance and unstable receipts require review without fault injection", () => {
  const receipt =
    "Checking $475.00 Savings $125.00 Checking to Savings · USD · No fees Transfer complete. $25.00 transferred.";
  const input = { journey: "transfer", value: "25.00", valid: true };
  const result = { status: 200, receipt, reload: receipt };
  assert.equal(evaluateInput(input, result).kind, "clean");
  assert.equal(
    evaluateInput(input, { ...result, reload: "" }).kind,
    "suspected",
  );
  const odd = evaluateInput({ ...input, valid: false, value: "2.5e1" }, result);
  assert.match(odd.name, /scientific notation/);
  assert.equal(odd.kind, "suspected");
});

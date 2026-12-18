import { test } from "node:test";
import assert from "node:assert/strict";
import {
  eligible,
  nextPage,
  scenario,
  quoteMatches,
} from "../framework/bank/discovery.mjs";
import { bankOrigin } from "../framework/bank/connection.mjs";
import { command } from "../framework/center/missions.mjs";
import { environment, liveRun } from "../framework/bank/live-coverage.mjs";
test("discovery accepts only observed same-origin unvisited money pages", () => {
  const root = bankOrigin + "/app/bank/";
  assert.deepEqual(
    eligible(
      [
        root + "requests",
        root + "transfer",
        root + "loans?x=1",
        root + "cards",
        root + "bills#x",
        "https://other.invalid/app/bank/loans",
      ],
      ["transfer"],
    ),
    ["requests"],
  );
  assert.throws(() => nextPage(() => ({ page: "transfer" }), ["bills"], []));
  assert.throws(() => nextPage(() => ({ page: "cards" }), ["cards"], []));
  assert.throws(() => nextPage(() => ({ page: "bills" }), [], []));
});
test("Codex receives only reviewed control names and generates bounded inputs", () => {
  const fields = [
    "loan-amount",
    "quote-interest",
    "quote-total",
    "private-text",
  ];
  const ask = (prompt) => {
    assert.doesNotMatch(prompt, /private-text/);
    return { value: 3179 };
  };
  assert.equal(scenario(ask, "loans", fields), 3179);
  assert.throws(() => scenario(ask, "loans", fields.slice(1)));
  for (const value of [0, 999, 9001, 1000.25, "5000", null])
    assert.throws(() => scenario(() => ({ value }), "loans", fields));
});
test("loan quote reconciles to the cent", () => {
  assert.ok(quoteMatches(3100, "$3.09", "$3,103.09"));
  assert.equal(quoteMatches(3100, "$3.09", "$3,103.08"), false);
  assert.throws(() => quoteMatches(3100, "unknown", "$3,103.09"));
});
test("discovery is a fixed command with separate live evidence", () => {
  const request = { mode: "liveExplore", goal: "discover" };
  const [id, title, , count, script, arg] = command(request, {});
  assert.deepEqual(
    [id, count, script, arg],
    ["discover", 9, "bank-explore", "discover"],
  );
  assert.throws(() => command({ ...request, submit: true }, {}));
  const run = {
    id: "qa-123-01234567",
    title,
    environment,
    findings: [],
    checks: Array.from({ length: 9 }, () => ({
      source: "Vibium live exploration",
      kind: "clean",
    })),
    status: "Completed",
    exitCode: 0,
  };
  assert.equal(liveRun(run).workflow, "discover");
  assert.equal(liveRun({ ...run, environment: "Local simulation" }), null);
});

import { priorInputs } from "../framework/bank/discovery.mjs";
test("prior input selection ignores incomplete runs and moves to the opposite half", () => {
  const check = {
    source: "Vibium live exploration",
    kind: "clean",
    name: "Discover loans",
    detail: "Input number 8999. Additional text.",
  };
  const run = {
    id: "qa-777-12345678",
    title: "Sandbox Bank discovery",
    environment,
    exitCode: 0,
    status: "Completed",
    findings: [],
    checks: Array.from({ length: 9 }, () => check),
  };
  assert.equal(priorInputs([{ ...run, exitCode: 2 }]).size, 0);
  assert.equal(
    priorInputs([{ ...run, environment: "Local simulation" }]).size,
    0,
  );
  const prior = priorInputs([run]);
  assert.equal(prior.get("loans"), 8999);
  const fields = ["loan-amount", "quote-interest", "quote-total"];
  assert.throws(() =>
    scenario(() => ({ value: 8999 }), "loans", fields, prior.get("loans")),
  );
  assert.equal(
    scenario(
      (prompt, schema) => ({ value: schema.value.maximum }),
      "loans",
      fields,
      8999,
    ),
    5000,
  );
  assert.equal(
    scenario(
      (prompt, schema) => ({ value: schema.value.minimum }),
      "loans",
      fields,
      5000,
    ),
    5001,
  );
});

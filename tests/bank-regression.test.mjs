import test from "node:test";
import assert from "node:assert/strict";
import { command } from "../framework/center/missions.mjs";
import {
  observe,
  networkResult,
  expectedCodes,
} from "../framework/bank/regression.mjs";
test("live regression runs only the fixed bank script", () => {
  assert.deepEqual(command({ mode: "regression" }, {}), [
    "regression",
    "Sandbox Bank regression",
    "",
    13,
    "bank-regression",
  ]);
  for (const key of ["url", "script", "amount", "email", "seeded"])
    assert.throws(() => command({ mode: "regression", [key]: true }, {}));
});
test("network evidence excludes unapproved endpoints, identifiers and query strings", () => {
  let capture;
  const seen = observe({
    onResponse(fn) {
      capture = fn;
    },
  });
  for (const url of [
    "https://other.invalid/api/bank/login",
    "https://agents-playground-app.onrender.com/api/bank/login/private",
    "https://agents-playground-app.onrender.com/api/bank/other",
  ])
    capture({ url: () => url, status: () => 200 });
  assert.equal(seen.size, 0);
  assert.equal(networkResult(seen).ok, false);
  for (const [key, code] of Object.entries(expectedCodes))
    capture({
      url: () =>
        "https://agents-playground-app.onrender.com/api/bank/" +
        key +
        "?private=123",
      status: () => code,
    });
  assert.equal(networkResult(seen).ok, true);
  assert.doesNotMatch(networkResult(seen).actual, /private|123|https/);
  seen.set("accounts", 503);
  assert.equal(networkResult(seen).ok, false);
});

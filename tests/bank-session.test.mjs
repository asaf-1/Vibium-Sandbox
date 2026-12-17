import { test } from "node:test";
import assert from "node:assert/strict";
import {
  disposableCustomer,
  requireRoute,
  steps,
} from "../framework/bank/session.mjs";
import { bankOrigin } from "../framework/bank/connection.mjs";
import { command } from "../framework/center/missions.mjs";

test("live session has one fixed entry point and no user-selected credentials", () => {
  assert.deepEqual(command({ mode: "session" }, {}), [
    "session",
    "Sandbox Bank customer session",
    "",
    steps.length,
    "bank-session",
  ]);
  for (const key of ["email", "password", "url", "script", "run"])
    assert.throws(() => command({ mode: "session", [key]: "other" }, {}));
  assert.equal(command({ mode: "bank" }, {}).at(-1), "bank-connect");
});
test("customer credentials are unique and synthetic", () => {
  const a = disposableCustomer(),
    b = disposableCustomer();
  assert.match(a.email, /^vibium-[a-f0-9]{24}@example\.test$/);
  assert.notEqual(a.email, b.email);
  assert.notEqual(a.password, b.password);
  assert.ok(a.password.length >= 32);
});
test("session actions reject redirects and unexpected pages", () => {
  requireRoute(bankOrigin + "/app/login", "login");
  for (const url of [
    "https://example.invalid/app/login",
    bankOrigin + "/app/signup",
    bankOrigin + "/app/login?next=other",
    bankOrigin + ".invalid/app/login",
  ])
    assert.throws(() => requireRoute(url, "login"));
});

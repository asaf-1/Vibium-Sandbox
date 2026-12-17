import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bankOrigin,
  loginUrl,
  loginState,
} from "../framework/bank/connection.mjs";
import { command } from "../framework/center/missions.mjs";

test("the deployed check has a fixed script and accepts no destination or credentials", () => {
  assert.deepEqual(command({ mode: "bank" }, {}), [
    "bank",
    "Sandbox Bank connection",
    "",
    2,
    "bank-connect",
  ]);
  for (const option of ["url", "script", "password", "text"])
    assert.throws(() => command({ mode: "bank", [option]: "ignored" }, {}));
});
test("only the signed-out bank page can pass the login checks", () => {
  const valid = {
    url: loginUrl,
    status: 200,
    title: "Sandbox Bank",
    controls: true,
    signup: bankOrigin + "/app/signup",
  };
  assert.equal(loginState(valid), "ready");
  for (const change of [
    { status: 503 },
    { status: 404 },
    { controls: false },
    { title: "Loading" },
    { url: bankOrigin + "/app/profile" },
    { signup: "https://example.invalid/app/signup" },
  ])
    assert.notEqual(loginState({ ...valid, ...change }), "ready");
});

test("Render transient statuses wait only on the approved login URL", () => {
  for (const status of [0, 502, 503, 504]) {
    assert.equal(loginState({ url: loginUrl, status }), "loading");
    assert.equal(
      loginState({ url: bankOrigin + "/app/profile", status }),
      "unexpected destination",
    );
  }
  assert.equal(loginState({ url: loginUrl, status: 404 }), "unavailable");
});

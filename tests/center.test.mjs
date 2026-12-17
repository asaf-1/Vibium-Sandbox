import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { center } from "../framework/center/server.mjs";
test("command center limits access, serializes runs and stops only the selected job", async (t) => {
  const cwd = process.cwd();
  mkdirSync("reports", { recursive: true });
  const tmp = mkdtempSync(resolve("reports", "center-test-"));
  process.chdir(tmp);
  mkdirSync("scripts");
  writeFileSync("scripts/bank-connect.mjs", "setTimeout(()=>{},10000)");
  const s = center();
  t.after(() => {
    s.shutdown();
    process.chdir(cwd);
    rmSync(tmp, { recursive: true, force: true });
  });
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  const origin = "http://127.0.0.1:" + s.address().port;
  const state = async () => await (await fetch(origin + "/state")).json();
  const post = async (path, source = origin) =>
    (
      await fetch(origin + path, {
        method: "POST",
        headers: { origin: source, "x-vibium": "center" },
      })
    ).status;
  const mission = async (body, source = origin) =>
    (
      await fetch(origin + "/mission", {
        method: "POST",
        headers: { origin: source, "x-vibium": "center" },
        body: JSON.stringify(body),
      })
    ).status;
  assert.equal((await state()).coverage.bank.status, "Missing");
  assert.ok(
    (await state()).coverage.rows.every(
      (r) => r.runs === 0 && r.mapped === null,
    ),
  );
  assert.equal(await mission({}, "https://example.invalid"), 403);
  for (const input of [
    { mode: "liveVerify", run: "missing", bug: "BUG-0123456789" },
    { mode: "visual", url: "https://example.invalid" },
    { mode: "benchmark" },
    { mode: "bank", url: "https://example.invalid" },
    { mode: "bank", script: "suite" },
    { mode: "session", email: "someone@example.test" },
    { mode: "session", url: "https://example.invalid" },
    { mode: "exploration", text: "Explore transfers after reload" },
    { mode: "investigate", file: "../outside.json" },
    { mode: "verify", bug: "BUG-1", run: "missing" },
    { mode: "custom", script: "benchmark" },
    { text: "x".repeat(2100) },
  ])
    assert.equal(await mission(input), 400);
  assert.equal((await state()).busy, false);
  for (const path of [
    "/package.json",
    "/reports/history.html",
    "/reports/analytics.html",
    "/reports/test/score.json",
    "/start/clean",
  ])
    assert.equal((await fetch(origin + path)).status, 404);
  assert.equal(await post("/start/clean", "https://example.invalid"), 403);
  assert.equal(await post("/cleanup", "https://example.invalid"), 403);
  assert.equal(await post("/cleanup"), 200);
  assert.equal(await post("/start/agent"), 404);
  assert.equal(await post("/start/clean"), 404);
  assert.equal(await mission({ mode: "bank" }), 202);
  assert.equal(await post("/cleanup"), 409);
  assert.equal(await mission({}), 409);
  assert.equal(await post("/start/demo"), 404);
  assert.equal(await post("/stop/wrong"), 404);
  assert.equal(await post("/stop/" + (await state()).job.key), 202);
  for (let i = 0; i < 50 && (await state()).busy; i++) await wait(50);
  const result = await state();
  assert.equal(result.job.state, "Stopped");
  assert.equal(result.history.length, 0);
});

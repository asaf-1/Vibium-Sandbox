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
  writeFileSync("scripts/benchmark.mjs", "setTimeout(()=>{},10000)");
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
  assert.deepEqual(
    (await state()).suites.map((row) => row[0]),
    ["clean", "regression", "explore", "visual", "demo"],
  );
  for (const path of [
    "/package.json",
    "/reports/test/score.json",
    "/start/clean",
  ])
    assert.equal((await fetch(origin + path)).status, 404);
  assert.equal(await post("/start/clean", "https://example.invalid"), 403);
  assert.equal(await post("/start/agent"), 404);
  assert.equal(await post("/start/clean"), 202);
  assert.equal(await post("/start/demo"), 409);
  assert.equal(await post("/stop/wrong"), 404);
  assert.equal(await post("/stop/" + (await state()).job.key), 202);
  for (let i = 0; i < 50 && (await state()).busy; i++) await wait(50);
  const result = await state();
  assert.equal(result.job.state, "Stopped");
  assert.equal(result.history.length, 0);
});

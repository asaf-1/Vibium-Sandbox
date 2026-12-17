import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve, join } from "node:path";
import {
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { manage } from "../framework/reporting/storage.mjs";
test("retention saves history first, preserves references and ignores unrelated files", (t) => {
  const cwd = process.cwd();
  mkdirSync("reports", { recursive: true });
  const tmp = mkdtempSync(resolve("reports", "storage-test-"));
  process.chdir(tmp);
  t.after(() => {
    process.chdir(cwd);
    rmSync(tmp, { recursive: true, force: true });
  });
  const dir = resolve("reports");
  const now = Date.UTC(2026, 11, 16);
  function make(n, status = "Completed") {
    const id = "qa-" + n;
    const finished = new Date(now - n * 86400000).toISOString();
    mkdirSync(join(dir, id), { recursive: true });
    writeFileSync(join(dir, id, "index.html"), "test");
    return {
      id,
      finished,
      started: finished,
      status,
      checks: [],
      findings: [],
    };
  }
  const runs = Array.from({ length: 7 }, (_, n) => make(n));
  runs.push(
    make(29, "Failed"),
    make(31, "Failed"),
    { ...make(32, "Failed"), findings: [{ kind: "confirmed" }] },
    { ...make(33), verification: { run: "qa-6" } },
    make(34),
  );
  writeFileSync(join(dir, "qa-34", "notes.txt"), "keep");
  const id = "old-2026-01-01T00-00-00-000Z";
  mkdirSync(join(dir, id));
  writeFileSync(
    join(dir, id, "run.json"),
    JSON.stringify({
      runId: id,
      status: "FAILED",
      startedAt: "2026-01-01",
      finishedAt: "2026-01-02",
    }),
  );
  mkdirSync("obsidian-vault/Plans", { recursive: true });
  runs.push(make(35));
  writeFileSync(
    "obsidian-vault/Plans/review.md",
    "[Review](../../reports/qa-35/index.html)",
  );
  const ledger = join(dir, "statistics.json");
  writeFileSync(ledger, "broken");
  assert.throws(() => manage(dir, runs, true, now));
  assert.ok(existsSync(join(dir, id)));
  writeFileSync(ledger, "[]");
  manage(dir, runs, true, now);
  const kept = runs.filter((r) => existsSync(join(dir, r.id)));
  assert.deepEqual(
    kept.map((r) => r.id),
    [0, 1, 2, 3, 4, 6, 29, 32, 33, 34, 35].map((n) => "qa-" + n),
  );
  assert.equal(existsSync(join(dir, id)), false);
  assert.equal(manage(dir, kept, true, now).length, 3);
  assert.equal(JSON.parse(readFileSync(ledger)).length, runs.length + 1);
});

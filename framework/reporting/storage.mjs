import { liveRun } from "../bank/live-coverage.mjs";
import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
  renameSync,
  rmSync,
  openSync,
  closeSync,
  unlinkSync,
} from "node:fs";
import { resolve, join } from "node:path";

const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const day = 86400000;
function contents(dir, check = false) {
  let bytes = 0,
    files = 0,
    safe = true;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (
      check &&
      !/^(?:defects|evidence|index\.html|summary\.(?:md|json)|score\.json|[AB]\.json|scripted\d+\.json|receipt-[\d-]+\.png|case-[\w-]+\.(?:png|json)|plan\.json|usage\.json|response-schema\.json|run\.json|result\.txt|\d+(?:-before|-receipt)?\.(?:png|json))$/.test(
        entry.name,
      )
    )
      safe = false;
    if (entry.isFile()) {
      bytes += statSync(file).size;
      files++;
    } else if (entry.isDirectory() && entry.name !== ".git") {
      const sub = contents(file, check);
      bytes += sub.bytes;
      files += sub.files;
      safe &&= sub.safe;
    } else safe = false;
  }
  return { bytes, files, safe };
}

export function storage(parent = resolve("reports")) {
  const { bytes, files } = contents(parent);
  return { bytes, files };
}

export function manage(parent, runs, clean = false, now = Date.now()) {
  const dir = resolve(parent);
  if (dir !== resolve("reports") || realpathSync(dir) !== dir) return [];
  const ledger = join(dir, "statistics.json");
  const lock = join(dir, ".retention-lock");
  if (existsSync(ledger) && realpathSync(ledger) !== ledger)
    throw Error("Unsafe statistics path");
  const fd = openSync(lock, "wx");
  try {
    const records = new Map(
      (existsSync(ledger) ? read(ledger) : []).map((row) => [row.id, row]),
    );
    const protectedIds = new Set(),
      candidates = [];
    const note = (text) => {
      for (const match of text.matchAll(
        /(?:reports[\\/]|\.\.\/(?!reports\/))([\w-]+)\//g,
      ))
        protectedIds.add(match[1]);
    };
    for (const folder of ["obsidian-vault/Plans", "docs"]) {
      if (existsSync(folder))
        for (const e of readdirSync(folder, { withFileTypes: true }))
          if (e.isFile() && e.name.endsWith(".md"))
            note(readFileSync(join(folder, e.name), "utf8"));
    }
    if (existsSync("README.md")) note(readFileSync("README.md", "utf8"));
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (!e.isDirectory() || !/^[-\w]+$/.test(e.name)) continue;
      const path = join(dir, e.name);
      const files = readdirSync(path, { withFileTypes: true });
      if (
        /^mission-benchmark-\d+$/.test(e.name) &&
        files.some((f) => f.isFile() && f.name === "benchmark.md")
      )
        note(readFileSync(join(path, "benchmark.md"), "utf8"));
      if (!files.some((f) => f.isFile() && f.name === "run.json")) continue;
      let r;
      try {
        r = read(join(path, "run.json"));
      } catch {
        continue;
      }
      if (
        r.runId !== e.name ||
        typeof r.startedAt !== "string" ||
        typeof r.finishedAt !== "string" ||
        !/[-]20\d\d-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z$/.test(e.name) ||
        !["PASSED", "FAILED"].includes(r.status) ||
        !(Date.parse(r.finishedAt) >= Date.parse(r.startedAt))
      )
        continue;
      const row = {
        id: e.name,
        started: r.startedAt,
        finished: r.finishedAt,
        status: r.status,
        checks: 1,
        findings: 0,
      };
      records.set(e.name, row);
      if (
        files.every(
          (f) => f.isFile() && ["result.txt", "run.json"].includes(f.name),
        )
      )
        candidates.push(row);
    }
    // Preserve a successful reference for each deployed workflow across unrelated runs.
    const latestLive = new Map();
    for (const r of runs) {
      const live = liveRun(r);
      if (live?.passed && !live.verify) {
        const last = latestLive.get(live.workflow);
        if (!last || r.finished > last.finished)
          latestLive.set(live.workflow, r);
      }
      const row = {
        id: r.id,
        started: r.started,
        finished: r.finished,
        status: r.status,
        checks: r.checks.length,
        findings: r.findings.length,
      };
      records.set(r.id, row);
      protectedIds.add(r.verification?.run);
      protectedIds.add(r.investigation?.run);
      note(JSON.stringify(r));
      if (
        r.checks.some((c) => ["confirmed", "suspected"].includes(c.kind)) ||
        r.findings.length ||
        r.verify ||
        r.verification ||
        r.investigation ||
        !/^(qa|benchmark|visual|hunt|explore)-\d+(-[a-f0-9]{8})?$/.test(r.id)
      )
        continue;
      if (["Completed", "Failed", "Needs review"].includes(r.status))
        candidates.push(row);
    }
    for (const r of latestLive.values()) protectedIds.add(r.id);
    const rows = [...records.values()].sort((a, b) =>
      b.started.localeCompare(a.started),
    );
    const tmp = ledger + ".tmp";
    writeFileSync(tmp, JSON.stringify(rows), { flag: "wx" });
    renameSync(tmp, ledger);
    const removed = new Set();
    if (clean) {
      let successes = 0;
      for (const row of candidates.sort((a, b) =>
        b.finished.localeCompare(a.finished),
      )) {
        const pass = ["Completed", "PASSED"].includes(row.status);
        if (pass ? ++successes <= 5 : now - Date.parse(row.finished) < 30 * day)
          continue;
        const path = resolve(dir, row.id);
        if (
          protectedIds.has(row.id) ||
          realpathSync(path) !== path ||
          !contents(path, true).safe
        )
          continue;
        rmSync(path, { recursive: true });
        removed.add(row.id);
      }
    }
    return rows.filter(
      (row) => removed.has(row.id) || !runs.some((r) => r.id === row.id),
    );
  } finally {
    closeSync(fd);
    unlinkSync(lock);
  }
}

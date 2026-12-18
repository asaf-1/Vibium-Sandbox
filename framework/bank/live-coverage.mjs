import { reviewLive } from "./review.mjs";
import { readFileSync, lstatSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { bankOrigin } from "./connection.mjs";

const workflows = {
  liveBenchmark: [
    "Sandbox Bank readiness benchmark",
    "Vibium live benchmark",
    3,
    "Fresh browser and readiness",
  ],
  bank: [
    "Sandbox Bank connection",
    "Read-only Vibium browser",
    2,
    "Browser and readiness endpoint",
  ],
  session: [
    "Sandbox Bank customer session",
    "Vibium · deployed customer session",
    5,
    "Browser",
  ],
  transfer: [
    "Sandbox Bank own-account transfer",
    "Vibium · deployed own-account transfer",
    9,
    "Browser",
  ],
  regression: [
    "Sandbox Bank regression",
    "Vibium live regression",
    13,
    "Browser and response codes",
  ],
  discover: [
    "Sandbox Bank discovery",
    "Vibium live exploration",
    9,
    "Codex and four live forms",
  ],
  liveExplore: [
    "Sandbox Bank exploration",
    "Vibium live exploration",
    9,
    "Codex and browser",
  ],
  visual: [
    "Sandbox Bank visual checks",
    "Vibium live visual",
    4,
    "Signed-out browser",
  ],
};
export const environment =
  "Deployed Sandbox Bank · " + new URL(bankOrigin).host;
export function liveRun(r) {
  if (
    !r ||
    r.environment !== environment ||
    !/^qa-\d+-[a-f0-9]{8}$/.test(r.id) ||
    !Array.isArray(r.checks) ||
    !r.checks.length ||
    !Array.isArray(r.findings)
  )
    return null;
  const workflow = Object.keys(workflows).find(
    (id) => workflows[id][0] === r.title,
  );
  if (!workflow) return null;
  const [, source, count, method] = workflows[workflow];
  if (
    !r.checks.every(
      (c) =>
        c?.source === source &&
        !c.seeded &&
        ["clean", "issue", "suspected"].includes(c.kind),
    ) ||
    r.findings.some((f) => f?.kind !== "suspected")
  )
    return null;
  const samples = r.checks
    .filter((c) => c.kind === "clean" && /^elapsedMs=\d{1,9}$/.test(c.detail))
    .map((c) => Number(c.detail.slice(10)));
  const passed =
    (workflow !== "liveBenchmark" || samples.length === 3) &&
    r.status === "Completed" &&
    r.exitCode === 0 &&
    r.checks.length === count &&
    r.checks.every((c) => c.kind === "clean") &&
    !r.findings.length;
  return {
    ...reviewLive(r),
    id: r.id,
    title: r.title,
    date: r.started,
    version: r.version ?? "unknown",
    durationMs: Date.parse(r.finished) - Date.parse(r.started),
    samples,
    workflow,
    method,
    target: bankOrigin,
    passed,
    status: passed
      ? "Completed"
      : r.findings.length
        ? "Needs review"
        : "Blocked",
    total: r.checks.length,
    findings: r.findings.length,
    issues: r.checks.filter((c) => c.kind === "issue").length,
  };
}

// Only explicit workflow mappings count. Test names alone cannot establish overlap.
function loadInventory(name) {
  const path = resolve("artifacts/imports", name);
  try {
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.size > 2_000_000 || realpathSync(path) !== path)
      throw Error();
    const { date, tests } = JSON.parse(readFileSync(path, "utf8"));
    if (
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      !Array.isArray(tests) ||
      !tests.length
    )
      throw Error();
    const ids = new Map(),
      counts = {
        visual: 0,
        discover: 0,
        liveExplore: 0,
        regression: 0,
        bank: 0,
        session: 0,
        transfer: 0,
        unmapped: 0,
      };
    for (const test of tests) {
      if (
        typeof test.id !== "string" ||
        !test.id.trim() ||
        ids.has(test.id.trim()) ||
        typeof test.workflow !== "string" ||
        !Object.hasOwn(counts, test.workflow)
      )
        throw Error();
      ids.set(test.id.trim(), test.workflow);
      counts[test.workflow]++;
    }
    return { status: "Loaded", date, total: ids.size, counts, ids };
  } catch (e) {
    return { status: e.code === "ENOENT" ? "Missing" : "Invalid" };
  }
}
export function inventory() {
  const { ids, ...current } = loadInventory("bank-inventory.json");
  if (!ids) return current;
  const prior = loadInventory("bank-inventory.previous.json");
  if (!prior.ids || prior.date >= current.date)
    return {
      ...current,
      comparison: prior.status === "Missing" ? "Missing" : "Invalid",
    };
  const changes = {
    from: prior.date,
    added: 0,
    removed: 0,
    remapped: 0,
    newUnmapped: 0,
  };
  for (const [id, workflow] of ids) {
    if (!prior.ids.has(id)) changes.added++;
    else if (prior.ids.get(id) !== workflow) changes.remapped++;
    if (workflow === "unmapped" && prior.ids.get(id) !== "unmapped")
      changes.newUnmapped++;
  }
  for (const id of prior.ids.keys()) if (!ids.has(id)) changes.removed++;
  return { ...current, comparison: "Loaded", changes };
}
export function liveCoverage(history, bank = inventory()) {
  const rows = Object.entries(workflows)
    .filter(([id]) => id !== "liveBenchmark")
    .map(([id, [title, , , method]]) => {
      const runs = history.filter((r) => r.workflow === id && !r.verify);
      return {
        id,
        title,
        method,
        runs: runs.length,
        passed: runs.filter((r) => r.passed).length,
        latest: runs[0]?.id,
        status: runs[0]?.status ?? "Untested",
        mapped: bank.counts?.[id] ?? null,
      };
    });
  return { target: bankOrigin, bank, rows };
}

import { readFileSync, lstatSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { readRound } from "../benchmark-reports.mjs";
import { bankProfile } from "./profile.mjs";
import { fixtureBuild } from "./build.mjs";
import { controls } from "./controls.mjs";
import { expectedReceipt } from "./receipt.mjs";
import { explorationScope } from "../exploration-mission.mjs";

// Revision 1 is the local simulator baseline. Matching an ID alone is insufficient.
const reviewed = { "TRF-001": 1, "PAY-001": 1, "CUR-001": 1 };
const labels = {
  transfer: "Transfers",
  payment: "Scheduled payments",
  currency: "Currency formatting",
};
export function contract(text) {
  const version = text.match(/^Version:\s*([0-9][\d.]{0,19})\s*$/im)?.[1];
  const date = text.match(/^Date:\s*(\d{4}-\d\d-\d\d)\s*$/im)?.[1];
  if (
    !version ||
    !date ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    throw Error("Invalid metadata");
  const entries = new Map();
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) =>
    /^\|\s*Feature ID\s*\|\s*Revision\s*\|/i.test(l.trim()),
  );
  if (
    start < 0 ||
    !/^\|\s*:?-{3,}:?\s*\|\s*:?-{3,}:?\s*\|/.test(lines[start + 1]?.trim())
  )
    throw Error("Missing table");
  for (const line of lines.slice(start + 2)) {
    if (!line.trim().startsWith("|")) break;
    const [, id, rev] = line
      .trim()
      .split("|")
      .map((s) => s.trim());
    if (
      !/^[A-Z]{2,8}-\d{3,6}$/.test(id) ||
      !/^[1-9]\d{0,5}$/.test(rev) ||
      entries.has(id) ||
      entries.size >= 100
    )
      throw Error("Invalid feature");
    entries.set(id, Number(rev));
  }
  if (!entries.size) throw Error("Empty table");
  return { version, date, entries };
}
export function localContract() {
  const path = resolve("QA-CONTRACT.md");
  try {
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.size > 65536 || realpathSync(path) !== path)
      throw Error();
    return { status: "Loaded", ...contract(readFileSync(path, "utf8")) };
  } catch (error) {
    return { status: error.code === "ENOENT" ? "Missing" : "Invalid" };
  }
}
export function testedFeatures(
  history,
  build = fixtureBuild(),
  root = "reports",
) {
  const tested = new Map();
  for (const run of history) {
    if (
      run.title !== "Codex mission exploration" ||
      !/^explore-\d+$/.test(run.id) ||
      run.exitCode !== 0
    )
      continue;
    try {
      const { plan, scores } = readRound(run.id, root);
      const primary = run.checks.filter(
        (c) => !c.source.endsWith("independent browser replay"),
      );
      if (
        plan.fixtureBuild !== build ||
        plan.status !== "Completed" ||
        !Array.isArray(plan.order) ||
        !Array.isArray(scores) ||
        scores.length !== primary.length ||
        primary.length !== 2 * plan.order.length
      )
        continue;
      for (const [i, key] of plan.order.entries()) {
        const pair = primary.slice(2 * i, 2 * i + 2);
        const feature = bankProfile.features.find((f) => f.key === key);
        if (
          feature &&
          plan.plan.some(
            (p) => p.journey === key && p.featureId === feature.id,
          ) &&
          pair.some((c) => c.score === "clean") &&
          pair.some((c) => c.score === "detected") &&
          pair.every((c, n) => {
            const score = scores[2 * i + n];
            if (
              (score.journey ?? "transfer") !== controls[key].fixture ||
              score.score !== c.score ||
              !/^evidence\/\d+\.json$/.test(c.evidence)
            )
              return false;
            const file = resolve(root, run.id, c.evidence);
            if (realpathSync(file) !== file) return false;
            const record = JSON.parse(readFileSync(file, "utf8"));
            return record.score === c.score && record.source === c.source;
          }) &&
          !tested.has(feature.id)
        )
          tested.set(feature.id, run.id);
      }
    } catch {
      /* Missing evidence cannot certify local coverage. */
    }
  }
  return tested;
}
export function coverage(tested, source = localContract()) {
  const entries = source.entries ?? new Map();
  const rows = bankProfile.features.map(({ id, key, expected }) => {
    const revision = entries.get(id);
    const changed = revision !== undefined && revision !== reviewed[id];
    const run = tested.get(id);
    const gap = changed || !run;
    const text = "Explore " + key + " after reload";
    const scope = explorationScope(text);
    if (scope.featureIds.length !== 1 || scope.featureIds[0] !== id)
      throw Error("Unexpected mission scope");
    return {
      id,
      label: labels[key],
      revision,
      run,
      status: changed
        ? "Revision changed"
        : !run
          ? "Missing local coverage"
          : source.entries && !revision
            ? "Unlisted"
            : "Tested locally",
      action: changed
        ? "Review the changed requirements before adapting the simulation."
        : !run
          ? "Check both local variants after reload."
          : source.entries && !revision
            ? "Confirm the inventory. No removal inferred."
            : "Clean and planted cases exercised on this build.",
      plan: gap
        ? [
            controls[key].task,
            "Check the local receipt before and after reload. Expect " +
              expectedReceipt(key, expected),
            "Compare the clean case with the seeded variant. Replay discrepancies and retain screenshots.",
          ]
        : null,
      draft: gap ? text : null,
      retest: gap ? null : text,
    };
  });
  for (const [id, revision] of entries)
    if (!reviewed[id])
      rows.push({
        id,
        revision,
        label: "Unregistered feature",
        status: "New feature",
        action: "Planning only. No approved local fixture.",
        plan: [
          "Confirm the starting state and expected behavior for " +
            id +
            " revision " +
            revision +
            ".",
          "Define synthetic inputs for a normal case and an invalid boundary case.",
          "Register a local form and receipt checks. Review before enabling execution.",
        ],
      });
  return {
    status: source.status,
    version: source.version,
    date: source.date,
    rows,
  };
}

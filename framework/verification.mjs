import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { bankProfile } from "./bank/profile.mjs";
import { controls } from "./bank/controls.mjs";
import { expectedReceipt, receiptResult } from "./bank/receipt.mjs";

function read(dir, name) {
  const path = resolve(dir, name);
  try {
    if (realpathSync(path) !== path) throw Error();
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw Error("Missing or unreadable local evidence: " + name);
  }
}

// A saved report can identify a case, never provide a URL or executable instructions.
export function loadFinding(root, bug, run) {
  if (
    !/^BUG-[A-F0-9]{10}$/.test(bug) ||
    (run !== undefined && !/^explore-\d+$/.test(run))
  )
    throw Error(
      "Use BUG-XXXXXXXXXX and optionally an explore-<timestamp> run ID.",
    );
  const ids = run
    ? [run]
    : readdirSync(root)
        .filter((id) => /^explore-\d+$/.test(id))
        .sort()
        .reverse();
  for (const id of ids) {
    const dir = resolve(root, id);
    let summary;
    try {
      summary = read(dir, "summary.json");
    } catch (e) {
      if (run) throw e;
      continue;
    }
    if (
      summary.id !== id ||
      summary.title !== "Codex mission exploration" ||
      !summary.finished ||
      !summary.findings?.some((f) => f.id === bug)
    )
      continue;
    if (realpathSync(resolve(dir, "index.html")) !== resolve(dir, "index.html"))
      throw Error("Missing original dashboard.");
    const check = summary.checks.find(
      (c) =>
        c.finding === bug && !c.source.endsWith("independent browser replay"),
    );
    const index = check?.source.match(
      / · case (?:case-)?([1-6])(?: · (?:detected|missed))?$/,
    )?.[1];
    if (!index) throw Error("No primary trial for this finding.");
    const score = read(dir, "score.json")[Number(index) - 1];
    const key = Object.keys(controls).find(
      (k) => controls[k].fixture === (score?.journey ?? "transfer"),
    );
    const seeded = score?.journey ? score.bug : score?.variant === "planted";
    if (
      !key ||
      !score ||
      (check.kind === "confirmed" && !seeded) ||
      typeof seeded !== "boolean" ||
      Boolean(check.seeded) !== seeded ||
      (score.journey
        ? score.case !== Number(index)
        : score.id !== "case-" + index ||
          !["planted", "clean"].includes(score.variant))
    )
      throw Error("The original fixture identity is inconsistent.");
    const feature = bankProfile.features.find((f) => f.key === key);
    const plan = read(dir, "plan.json");
    const item = plan.plan.find((p) => p.journey === key);
    if (
      item?.featureId !== feature.id ||
      !isDeepStrictEqual(item.expected, feature.expected)
    )
      throw Error("The approved business rule has changed or is missing.");
    const original = read(dir, "case-" + index + ".json");
    const observation = read(dir, "case-" + index + "-observation.json");
    const control = controls[key];
    const action = original.plan;
    if (
      action?.field !== control.field ||
      action.button !== control.button ||
      !control.values.includes(action.value) ||
      !original.before?.page ||
      !isDeepStrictEqual(original.before, observation.before) ||
      typeof original.observed !== "string" ||
      typeof original.reloaded !== "string" ||
      !original.observed ||
      !original.reloaded ||
      original.observed !== observation.observed ||
      original.reloaded !== observation.reloaded
    )
      throw Error("The saved action or receipt evidence does not match.");
    const expected = expectedReceipt(key, feature.expected);
    if (!receiptResult(expected, original).mismatch)
      throw Error("The original evidence does not show a receipt mismatch.");
    return {
      run: id,
      bug,
      key,
      seeded,
      expected,
      original,
      control,
      build: plan.fixtureBuild,
      target: summary.target,

      replay: {
        field: control.field,
        button: control.button,
        value: action.value,
        expected,
      },
    };
  }
  throw Error(
    "No matching local mission finding. Supply a Phase 13 receipt defect ID.",
  );
}

export function verdict(finding, attempts, current) {
  const valid = attempts.filter((a) => !a.blocked);
  const matches = valid.filter(
    (a) => receiptResult(finding.expected, finding.original, a).reproduced,
  ).length;
  const blocked = attempts.length - valid.length;
  let status = "Inconclusive",
    reason =
      "The original symptom was absent, but the evidence does not establish a fix.";
  if (matches) {
    status = "Still reproducible";
    reason =
      matches < valid.length
        ? "The symptom was intermittent."
        : "The original receipt discrepancy occurred again.";
  } else if (valid.length === 0) {
    status = "Blocked";
    reason = "No comparable attempt completed.";
  } else if (valid.some((a) => receiptResult(finding.expected, a).mismatch)) {
    reason =
      "A different receipt discrepancy was observed. Investigate it separately.";
  } else if (
    valid.length === 2 &&
    !blocked &&
    !finding.seeded &&
    finding.target &&
    finding.target === current.target &&
    current.verify === finding.bug &&
    /^[a-f0-9]{64}$/.test(finding.build) &&
    /^[a-f0-9]{64}$/.test(current.build) &&
    current.build !== finding.build
  ) {
    status = "Verified fixed";
    reason =
      "Both attempts passed the linked regression on the updated local fixture.";
  }
  return { status, reason, matches, valid: valid.length, blocked };
}

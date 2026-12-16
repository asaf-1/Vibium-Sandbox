import { readFileSync, realpathSync, statSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { safe } from "./reporting/report.mjs";

function localFile(file) {
  try {
    return realpathSync(file) === file && statSync(file).isFile();
  } catch {
    return false;
  }
}
function read(path) {
  if (!localFile(path) || statSync(path).size > 16 * 1024 * 1024)
    throw Error("Missing, redirected or oversized evidence file.");
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw Error("Invalid JSON evidence.");
  }
}

const explanations = {
  planted: [
    "Expected planted behavior",
    "High",
    "This trial deliberately exercises a faulty variant.",
    "Compare with the matching clean control before filing a defect.",
  ],
  reproduced: [
    "Previously reported symptom",
    "High",
    "The verification run matched the original discrepancy.",
    "Review both attempts and the original report before changing its status.",
  ],
  product: [
    "Suspected application issue",
    "Medium",
    "The recorded assertion disagrees with the expected outcome. A test or fixture error remains possible.",
    "Repeat the same action on fresh data and compare the rendered result with the requirement.",
  ],
  environment: [
    "Environment or setup",
    "Medium",
    "A prerequisite or capture setting prevented a comparable check.",
    "Check browser availability, viewport, zoom and service readiness before repeating the check.",
  ],
  automation: [
    "Automation or assertion",
    "Medium",
    "The runner recorded a control, locator or assertion problem.",
    "Inspect the visible control and expectation before changing the test.",
  ],
  fixture: [
    "Fixture or test data",
    "Medium",
    "The recorded setup or test data could not be matched.",
    "Verify the starting data, selected variant and fixture revision.",
  ],
  timing: [
    "Timing or synchronization",
    "Low",
    "A wait expired. That alone cannot distinguish slow setup, an unavailable element or a product problem.",
    "Compare the last completed action with readiness and rendering timestamps.",
  ],
  scoring: [
    "Explorer assessment",
    "High",
    "The explorer assessment disagreed with the fixture score.",
    "Review the saved receipt, expected rule and model verdict together.",
  ],
  unknown: [
    "Unresolved",
    "Low",
    "There is insufficient evidence to assign a cause.",
    "Collect the first error, expected outcome and screenshot from a comparable run.",
  ],
  clean: [
    "No failure recorded",
    "High",
    "The available checks completed without a discrepancy.",
    "No action is required for this run.",
  ],
};
function classify(c, r) {
  if (!c) return r.exitCode ? "unknown" : "clean";
  if (c.score === "inconclusive") return "unknown";
  if (
    r.verification?.status === "Still reproducible" &&
    c.name === "Original symptom reproduced"
  )
    return "reproduced";
  if (["false alarm", "missed"].includes(c.score)) return "scoring";
  if (c.kind === "confirmed") return "planted";
  if (c.kind === "suspected") return "product";
  const message = c.name + " " + c.actual;
  if (/timeout|timed out|wait expired|timedout/i.test(message)) return "timing";
  if (
    /fixture|test data|initial visible state|missing or unreadable|no matching local mission/i.test(
      message,
    )
  )
    return "fixture";
  if (
    /dimensions changed|ECONNREFUSED|readiness|service unavailable|browser.*(?:install|launch)|sign.in required/i.test(
      message,
    )
  )
    return "environment";
  if (
    /strict mode violation|locator|selector|approved local form|assertionerror/i.test(
      message,
    )
  )
    return "automation";
  return "unknown";
}

// Separate expected failures from the first unexplained check, preserving run order.
export function diagnose(r) {
  const planted = r.checks.filter((c) => c.kind === "confirmed").length;
  let i = r.checks.findIndex(
    (c) =>
      ["issue", "suspected"].includes(c.kind) ||
      ["missed", "false alarm", "inconclusive"].includes(c.score),
  );
  if (i < 0)
    i = r.checks.findIndex((c) => c.recovered || c.kind === "confirmed");
  const check = r.checks[i];
  const previous = r.checks
    .slice(0, i < 0 ? r.checks.length : i)
    .findLast((c) => c.kind === "clean" && !c.recovered);
  let category = classify(check, r);
  if (
    !check &&
    r.verification &&
    ["Blocked", "Inconclusive"].includes(r.verification.status)
  )
    category = "unknown";
  const [label, confidence, reason, next] = explanations[category];
  return {
    category,
    label,
    confidence,
    reason,
    next,
    planted,
    position: i + 1,
    check: safe(check?.name),
    lastPass: safe(previous?.name),
    expected: safe(check?.expected),
    actual: safe(check?.actual),
    context: safe(check?.source),
    links: [],
  };
}

function comparable(root, r, c) {
  if (!c?.name) return;
  let best;
  for (const id of readdirSync(root)) {
    if (!/^[\w-]+$/.test(id) || id === r.id) continue;
    let old;
    try {
      old = read(resolve(root, id, "summary.json"));
    } catch {
      continue;
    }
    if (
      old?.id !== id ||
      old.title !== r.title ||
      old.target !== r.target ||
      old.environment !== r.environment ||
      !old.finished ||
      !(old.finished <= r.started) ||
      best?.finished >= old.finished ||
      !Array.isArray(old.checks)
    )
      continue;
    const match = old.checks.find(
      (x) =>
        x?.name === c.name &&
        x.source === c.source &&
        x.expected === c.expected &&
        x.seeded === c.seeded,
    );
    if (match && localFile(resolve(root, id, "index.html")))
      best = { id, finished: old.finished, kind: safe(match.kind) };
  }
  return best;
}
export function investigate(root, id) {
  if (!/^[a-z]+-[\w-]+$/i.test(id))
    throw Error("Provide a saved local run folder name.");
  const dir = resolve(root, id),
    r = read(resolve(dir, "summary.json"));
  if (
    r?.id !== id ||
    !r.finished ||
    r.investigation ||
    !Array.isArray(r.checks) ||
    !r.checks.length ||
    !r.checks.every(
      (c) =>
        ["clean", "confirmed", "suspected", "issue"].includes(c?.kind) &&
        typeof c.name === "string",
    )
  )
    throw Error("Expected a completed test run containing recorded checks.");
  const result = diagnose(r);
  result.run = id;
  result.suite = safe(r.title);
  result.environment = safe(r.environment);
  result.exitCode = r.exitCode;
  result.checkCount = r.checks.length;
  result.runtime = [
    r.platform,
    r.node && "Node " + r.node,
    r.version && "Vibium " + r.version,
  ]
    .filter(Boolean)
    .map(safe)
    .join(" · ");
  if (localFile(resolve(dir, "index.html")))
    result.links.push(["Original report", id + "/index.html"]);
  const c = r.checks[result.position - 1];
  if (!c) return result;
  const previous = comparable(root, r, c);
  if (previous)
    result.comparison =
      "The earlier matching check was recorded as " + previous.kind + ".";
  if (previous)
    result.links.push([
      "Earlier matching check · " + previous.kind,
      previous.id + "/index.html",
    ]);
  try {
    if (
      !/^evidence\/\d+\.json$/.test(c.evidence) ||
      !isDeepStrictEqual(read(resolve(dir, c.evidence)), c)
    )
      throw Error();
    result.links.push(["Check evidence", id + "/" + c.evidence]);
  } catch {
    Object.assign(result, {
      category: "unknown",
      label: "Evidence incomplete",
      confidence: "Low",
      reason: "The check evidence is missing or disagrees with the summary.",
      next: "Recover the original evidence before drawing conclusions.",
    });
    return result;
  }
  for (const [key, label] of [
    ["before", "Before"],
    ["receipt", "Receipt"],
    ["picture", "Screenshot"],
  ]) {
    const file = c[key];
    if (
      file &&
      /^evidence\/\d+(?:-before|-receipt)?\.png$/.test(file) &&
      localFile(resolve(dir, file))
    )
      result.links.push([label, id + "/" + file]);
  }
  if (/^evidence\/[\w-]+$/.test(c.visual?.folder)) {
    for (const stage of ["reference", "current", "diff"]) {
      const file = c.visual.folder + "/" + stage + ".png";
      if (localFile(resolve(dir, file)))
        result.links.push([stage, id + "/" + file]);
    }
  }
  if (
    r.title === "Codex mission exploration" &&
    /^BUG-[A-F0-9]{10}$/.test(c.finding) &&
    /^explore-\d+$/.test(id)
  )
    result.next +=
      " To replay this finding locally, run npm run mission:verify -- " +
      c.finding +
      " " +
      id +
      ".";
  return result;
}

// Import only JSON reporter outcomes. Never open attachments, execute steps or copy raw errors.
export function investigateImport(root, file) {
  if (!/^[a-zA-Z0-9_-]+\.json$/.test(file))
    throw Error("Use a JSON filename in artifacts/imports.");
  const data = read(resolve(root, file));
  if (!Array.isArray(data?.suites))
    throw Error("Expected a JSON reporter suites array.");
  const checks = [];
  let retries = 0;
  function visit(suites, depth) {
    if (depth > 32) throw Error("Suite nesting exceeds the supported limit.");
    for (const suite of suites) {
      for (const spec of suite.specs ?? [])
        for (const test of spec.tests ?? []) {
          const results = test.results;
          if (!Array.isArray(results) || !results.length) continue;
          const last = results.at(-1);
          if (last.status === "skipped") continue;
          const expected = test.expectedStatus ?? "passed";
          const passed = last.status === expected;
          const transient =
            passed && results.some((x) => x.status !== expected);
          const failure = transient
            ? results.find((x) => x.status !== expected)
            : last;
          const message = String(
            failure.error?.message ?? failure.errors?.[0]?.message ?? "",
          );
          const status = [
            "failed",
            "passed",
            "timedOut",
            "interrupted",
          ].includes(failure.status)
            ? failure.status
            : "unknown";
          const category = classify(
            { name: "", actual: status + " " + message },
            {},
          );
          if (transient) retries++;
          checks.push({
            name: safe(spec.title) || "Unnamed test",
            kind: passed ? "clean" : "issue",
            recovered: transient,
            expected:
              expected === "failed" ? "Expected failure" : "Expected pass",
            actual: transient
              ? "Matched expectation on retry after " + status
              : status,
            source: safe(test.projectName),
            category,
          });
        }
      visit(suite.suites ?? [], depth + 1);
    }
  }
  visit(data.suites, 0);
  if (!checks.length && !data.errors?.length)
    throw Error("No executed test outcomes in this file.");
  if (data.errors?.length)
    checks.push({
      kind: "issue",
      name: "Reporter error",
      actual: "Global test runner error",
    });
  const result = diagnose({ checks });
  const c = checks[result.position - 1];
  if (c?.category) {
    const category = c.category;
    const [label, confidence, reason, next] = explanations[category];
    Object.assign(result, { category, label, confidence, reason, next });
  }
  return {
    ...result,
    checkCount: checks.length,
    run: file,
    suite: "Imported JSON reporter",
    environment: "Offline evidence only",
    retries,
  };
}

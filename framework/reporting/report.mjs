import { createHash, randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  existsSync,
} from "node:fs";
import { join, resolve, basename } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { manage } from "./storage.mjs";
import { renderAnalytics } from "./analytics-view.mjs";
import { renderDashboard, renderHistory } from "./view.mjs";

const version = JSON.parse(
  readFileSync(
    resolve(
      createRequire(import.meta.url).resolve("vibium"),
      "../../package.json",
    ),
    "utf8",
  ),
).version;
const write = (file, data) =>
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const hash = (s) =>
  createHash("sha256").update(s).digest("hex").slice(0, 10).toUpperCase();
// Only publish selected fields. Never copy transcripts, input values or raw HTTP logs.
export const safe = (value) =>
  String(value ?? "")
    .replace(/https?:\/\/[^\s]+/gi, "[link removed]")
    .replace(/[\w.+-]+@[\w.-]+/g, "[email]")
    .replace(
      /\bbearer\s+\S+|\b(?:authorization|password|token|api[_-]?key|cookie|secret|session)\b["']?\s*[:=]\s*[^\n]*/gi,
      "[private]",
    )
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 500);
const md = (s) => String(s).replace(/[\\`*_<>\[\]#|]/g, "\\$&");

export function begin(
  title,
  environment = "Local simulation",
  dir = resolve(
    process.env.VIBIUM_REPORT_ROOT || "reports",
    "qa-" + Date.now() + "-" + randomUUID().slice(0, 8),
  ),
) {
  mkdirSync(join(dir, "defects"), { recursive: true });
  mkdirSync(join(dir, "evidence"), { recursive: true });
  const data = {
    id: basename(dir),
    title: safe(title),
    environment: safe(environment),
    ...(process.env.VIBIUM_TARGET_ID
      ? { target: hash(process.env.VIBIUM_TARGET_ID) }
      : {}),
    ...(/^BUG-[A-F0-9]{10}$/.test(process.env.VIBIUM_VERIFY)
      ? { verify: process.env.VIBIUM_VERIFY }
      : {}),
    started: new Date().toISOString(),
    version,
    node: process.version,
    platform: process.platform,
    status: "Running",
    checks: [],
    findings: [],
  };
  write(join(dir, "summary.json"), data);
  if (process.env.VIBIUM_CENTER === "1" && process.connected)
    process.send?.({ run: data.id });
  return dir;
}

// Scripted workers execute sequentially. Each completed check immediately persists its own evidence.
export function record(dir, entry) {
  const file = join(dir, "summary.json");
  const data = read(file);
  const {
    kind,
    name,
    expected,
    actual,
    source,
    steps = [],
    impact,
    detail,
  } = entry;
  const check = {
    kind,
    name: safe(name),
    source: safe(source),
    expected: safe(expected),
    actual: safe(actual),
    steps: steps.map(safe),
    detail: safe(detail),
  };
  check.evidence =
    "evidence/" + String(data.checks.length + 1).padStart(3, "0") + ".json";
  if (entry.seeded) check.seeded = true;
  if (
    ["clean", "detected", "missed", "false alarm", "inconclusive"].includes(
      entry.score,
    )
  )
    check.score = entry.score;
  if (entry.visual) {
    check.visual = entry.visual;
    data.reference = { id: entry.visual.ref, approved: entry.visual.approved };
  }
  if (entry.picture && existsSync(entry.picture)) {
    check.picture = check.evidence.replace(".json", ".png");
    writeFileSync(join(dir, check.picture), readFileSync(entry.picture));
  }
  if (/^case-\d+(-repeat)?$/.test(entry.capture)) {
    for (const stage of ["before", "receipt"]) {
      const source = join(dir, entry.capture + "-" + stage + ".png");
      if (!existsSync(source)) continue;
      check[stage] = check.evidence.replace(".json", "-" + stage + ".png");
      writeFileSync(join(dir, check[stage]), readFileSync(source));
    }
  }
  data.checks.push(check);
  if (kind === "confirmed" || kind === "suspected") {
    const id =
      "BUG-" +
      hash(entry.key || [check.name, check.expected, check.actual].join("|"));
    check.finding = id;
    let f = data.findings.find((x) => x.id === id);
    if (!f) {
      f = {
        id,
        kind,
        title: check.name,
        expected: check.expected,
        actual: check.actual,
        impact: safe(impact),
        steps: check.steps,
        evidence: [],
      };
      data.findings.push(f);
    }
    if (entry.regression) f.regression = entry.regression;
    f.evidence.push(check.evidence);
    const evidence = data.checks.filter((x) => x.finding === id);
    f.repeat =
      evidence.length === 1
        ? "Observed once. A fresh run is needed to check reproducibility."
        : "Observed in " + evidence.length + " separate cases in this run.";
    const lines = [
      "# " + id + " · " + md(f.title),
      "",
      md(f.actual),
      "",
      "**User impact** — " + md(f.impact),
      "",
      "## How to reproduce",
      "",
      ...f.steps.map((s, i) => i + 1 + ". " + md(s)),
      "",
      "## Expected result",
      "",
      md(f.expected),
      "",
      "## Actual result",
      "",
      md(f.actual),
      "",
      "## Verification",
      "",
      kind === "confirmed"
        ? "Confirmed in a deliberately altered local simulation."
        : "Suspected. Review this result before filing a product issue.",
      "",
      f.repeat,
      "",
      ...(check.visual
        ? [
            "## Visual comparison",
            "",
            (check.visual.approved
              ? "Approved reference "
              : "Candidate reference ") +
              check.visual.ref +
              " · " +
              check.visual.count +
              " changed pixels. Pink highlights the differences.",
            "",
            ["reference", "current", "diff"]
              .map(
                (name) =>
                  "[" +
                  name +
                  "](../" +
                  check.visual.folder +
                  "/" +
                  name +
                  ".png)",
              )
              .join(" · "),
            "",
          ]
        : []),
      ...evidence.map(
        (x, i) =>
          "- [Observation " +
          (i + 1) +
          "](../" +
          x.evidence +
          ") · " +
          md(x.source) +
          (x.before ? " · [Before](../" + x.before + ")" : "") +
          (x.receipt ? " · [Receipt](../" + x.receipt + ")" : "") +
          (x.picture ? " · [Screenshot](../" + x.picture + ")" : ""),
      ),
      "",
      ...(f.regression
        ? [
            "## Regression test for review",
            "",
            f.regression.verified
              ? "The candidate caught this exact difference and passed on the clean page."
              : "Verification failed. Inspect the results before relying on this candidate.",
            "",
            "[Test source](../regressions/" +
              f.regression.journey +
              ".ts.txt) · [Verification results](../regressions/" +
              f.regression.journey +
              ".json)",
            "",
          ]
        : []),
      "## Run details",
      "",
      data.started +
        " · " +
        md(data.environment) +
        " · Vibium " +
        version +
        " · Node " +
        data.node +
        " · " +
        data.platform,
      "",
      "[Back to run](../index.html)",
    ];
    writeFileSync(join(dir, "defects", id + ".md"), lines.join("\n") + "\n");
  }
  write(join(dir, check.evidence), check);
  write(file, data);
}

// Rebuild a local, offline history without modifying older run folders.
export function finish(dir, code, verification) {
  const file = join(dir, "summary.json");
  const data = read(file);
  if (
    !data.checks.length ||
    (code &&
      !verification &&
      !data.checks.some((c) =>
        ["issue", "suspected", "confirmed"].includes(c.kind),
      ))
  ) {
    record(dir, {
      kind: "issue",
      name: "Run incomplete",
      actual:
        "The runner ended without a complete result. Check the terminal for a startup or execution error.",
    });
  }
  const result = read(file);
  result.exitCode = code;
  result.finished = new Date().toISOString();
  result.status = code
    ? "Failed"
    : result.checks.some((c) => c.kind === "issue")
      ? "Needs review"
      : result.findings.length
        ? "Findings recorded"
        : "Completed";
  if (verification) {
    result.verification = verification;
    result.status = verification.status;
  }
  write(file, result);
  writeFileSync(join(dir, "index.html"), renderDashboard(result));
  const summary = [
    "# " + result.title,
    "",
    result.started +
      " · " +
      result.environment +
      " · " +
      result.status +
      " · Exit " +
      code,
    ...(result.reference
      ? [
          "",
          (result.reference.approved
            ? "Approved reference "
            : "Candidate pending review ") + result.reference.id,
        ]
      : []),
    "",
    ...(verification
      ? [
          "## " + verification.status,
          "",
          md(verification.reason),
          "",
          verification.matches +
            " of " +
            verification.valid +
            " valid attempts matched. Blocked attempts " +
            verification.blocked +
            ".",
          "",
          ...(verification.run
            ? [
                "[Original " +
                  verification.bug +
                  "](../" +
                  verification.run +
                  "/index.html) · " +
                  (verification.seeded ? "Planted" : "Unseeded"),
                "",
                md(verification.task),
                "",
                "Expected — " + md(verification.expected),
                "",
                "Original submission — " + md(verification.original),
                "",
                "Original reload — " + md(verification.reload),
                "",
              ]
            : []),
        ]
      : []),
    verification
      ? ""
      : result.findings.length
        ? "## Findings"
        : "No product defects recorded.",
    ...result.findings.map(
      (f) => "- [" + md(f.title) + "](defects/" + f.id + ".md) · " + f.kind,
    ),
    "",
    "## Checks",
    ...result.checks.map(
      (c) =>
        "- [" +
        md(c.name) +
        "](" +
        c.evidence +
        ") · " +
        c.kind +
        " " +
        md(c.actual),
    ),
  ];
  writeFileSync(join(dir, "summary.md"), summary.join("\n") + "\n");
  const parent = resolve(dir, "..");
  rebuild(parent, true);
  console.log("\nQA report  " + pathToFileURL(join(dir, "index.html")).href);
}
export function readHistory(parent) {
  mkdirSync(parent, { recursive: true });
  const history = [];
  for (const folder of readdirSync(parent, { withFileTypes: true })) {
    if (!folder.isDirectory() || !/^([\w-]+)$/.test(folder.name)) continue;
    const path = join(parent, folder.name, "summary.json");
    if (
      !existsSync(path) ||
      !existsSync(join(parent, folder.name, "index.html"))
    )
      continue;
    try {
      const r = read(path);
      if (
        r.id === folder.name &&
        typeof r.started === "string" &&
        typeof r.finished === "string" &&
        Date.parse(r.finished) >= Date.parse(r.started) &&
        Array.isArray(r.findings) &&
        Array.isArray(r.checks) &&
        r.checks.every(
          (c) => typeof c?.name === "string" && typeof c.source === "string",
        )
      )
        history.push(r);
    } catch {}
  }
  history.sort((a, b) => b.started.localeCompare(a.started));
  return history;
}
export function rebuild(parent, clean = false) {
  const history = readHistory(parent);
  const compact = manage(parent, history, clean);
  const retained = history.filter((r) =>
    existsSync(join(parent, r.id, "index.html")),
  );
  writeFileSync(join(parent, "history.html"), renderHistory(retained, compact));
  writeFileSync(
    join(parent, "analytics.html"),
    renderAnalytics(retained, parent),
  );
  console.log(
    "Analytics  " + pathToFileURL(join(parent, "analytics.html")).href,
  );
  return retained;
}

// Synchronous exit handler also covers uncaught errors and nonzero test exits.
export function automatic(...args) {
  const dir = begin(...args);
  process.once("exit", (code) => finish(dir, code));
  return (entry) => record(dir, entry);
}

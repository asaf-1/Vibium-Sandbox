import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function scores(parent, id) {
  const map = new Map();
  try {
    for (const row of JSON.parse(
      readFileSync(join(parent, id, "score.json"), "utf8"),
    )) {
      const key = row.journey
        ? row.mode + " · round " + row.round + " · case " + row.case
        : "Blind transfer · case " + row.id;
      map.set(key, row);
    }
  } catch {
    /* Ordinary suites have no score file. */
  }
  return map;
}
const digest = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 12);
function classify(c, r, score) {
  const name = c.name.replace(/^Unexpected result in /, "");
  const visual = !!c.visual;
  const type = visual
    ? "Visual"
    : /^(Blind transfer|blind ·|Codex ·)/i.test(c.source) ||
        (/exploration|hunt/i.test(r.title) && !/^scripted/.test(c.source))
      ? "Autonomous"
      : "Scripted";
  const feature = /transfer/i.test(name + " " + c.source)
    ? "Transfers"
    : /bill|payment/i.test(name + " " + c.source)
      ? "Payments"
      : /currency/i.test(name + " " + c.source)
        ? "Currency"
        : "Other";
  const screen = c.visual?.screen || "Unspecified";
  const planted =
    c.kind === "confirmed" ||
    score?.bug === true ||
    score?.variant === "planted" ||
    !!c.seeded;
  const group = planted ? "Planted" : "Unseeded";
  const scenario = planted && !visual && feature !== "Other" ? feature : name;
  const scope =
    planted && !visual && /^Local simulation/.test(r.environment)
      ? "Local simulation"
      : r.environment;
  const key = digest([
    scope,
    r.target,
    group,
    screen,
    visual && !planted ? c.source : scenario,
    planted ? "" : c.source,
  ]);
  const bug = /^BUG-[A-F0-9]{10}$/.test(c.finding) ? c.finding : null;
  const outcome =
    c.score ||
    score?.score ||
    (visual && c.kind === "confirmed" ? "detected" : null) ||
    (c.kind === "issue" ? "Review" : bug ? "Finding" : "Passed");
  return {
    name,
    scenario,
    type,
    feature,
    screen,
    group,
    key,
    bug,
    outcome,
    kind: c.kind,
    evidence: /^evidence\/\d+\.json$/.test(c.evidence) ? c.evidence : null,
  };
}

// Resolve events before applying any display filters.
export function timeline(history, parent) {
  const runs = [],
    seen = new Map();
  for (const r of [...history].sort((a, b) =>
    a.started.localeCompare(b.started),
  )) {
    if (
      r.investigation ||
      r.verification ||
      ["Evidence review", "Smoke verification"].includes(r.title)
    )
      continue;
    const index = scores(parent, r.id),
      rows = [],
      events = new Map();
    for (const c of r.checks) {
      if (/independent browser replay$/.test(c.source)) {
        const original = rows.find((x) => x.bug && x.bug === c.finding);
        if (original && original.state === "New") original.state = "Reproduced";
        continue;
      }
      const row = classify(
        c,
        r,
        index.get(c.source.replace(/ · (detected|missed)$/, "")),
      );
      rows.push(row);
      if (!row.bug) continue;
      if (events.has(row.key)) {
        row.repeat = true;
        continue;
      }
      const previous = seen.get(row.key);
      row.state = !previous ? "New" : previous.fixed ? "Reopened" : "Open";
      row.first = !previous;
      events.set(row.key, row);
      seen.set(row.key, { bug: row.bug, fixed: false });
    }
    for (const row of rows) {
      const prev = seen.get(row.key);
      if (
        row.kind === "clean" &&
        row.group === "Unseeded" &&
        prev &&
        !prev.fixed &&
        r.verify === prev.bug &&
        r.target &&
        r.exitCode === 0 &&
        !events.has(row.key)
      ) {
        row.state = "Verified fixed";
        row.verified = prev.bug;
        prev.fixed = true;
      }
    }
    runs.push({
      id: r.id,
      title: r.title,
      date: r.started,
      seconds: (Date.parse(r.finished) - Date.parse(r.started)) / 1000,
      rows,
    });
  }
  return runs;
}
export function metrics(rows) {
  const count = (fn) => rows.filter(fn).length;
  const passed = count((x) => x.kind === "clean" && x.group === "Unseeded");
  const alarms = count((x) => x.outcome === "false alarm");
  const hits = count((x) => x.outcome === "detected");
  const percent = (a, b) => (b ? Math.round((100 * a) / b) : null);
  const defects = rows.filter((x) => x.state && x.bug);
  return {
    pass: percent(
      passed,
      passed + count((x) => x.kind === "suspected" && x.group === "Unseeded"),
    ),
    falseRate: percent(alarms, alarms + count((x) => x.outcome === "clean")),
    detection: percent(hits, hits + count((x) => x.outcome === "missed")),
    new: defects.filter((x) => x.first).length,
    recurring: defects.filter((x) => !x.first).length,
    fixed: count((x) => x.state === "Verified fixed"),
    visual: defects.filter((x) => x.type === "Visual").length,
    planted: defects.filter((x) => x.group === "Planted").length,
    unexpected: defects.filter((x) => x.group === "Unseeded").length,
    review: count((x) => x.kind === "issue"),
  };
}

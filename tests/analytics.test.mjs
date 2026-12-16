import test from "node:test";
import assert from "node:assert/strict";
import { timeline, metrics } from "../framework/reporting/analytics.mjs";
import { renderAnalytics } from "../framework/reporting/analytics-view.mjs";
import { rebuild } from "../framework/reporting/report.mjs";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { resolve } from "node:path";

const bug = "BUG-123456789A";
const pass = { name: "Transfer", kind: "clean", source: "workflow" };
const fail = {
  ...pass,
  name: "Unexpected result in Transfer",
  kind: "suspected",
  finding: bug,
};
const run = (i, checks, extra = {}) => ({
  id: "run-" + i,
  title: "Suite",
  environment: "Fixture",
  target: "one",
  started: "2026-12-0" + i,
  finished: "2026-12-0" + i,
  checks,
  exitCode: 0,
  ...extra,
});
test("only the linked passing regression closes a finding, with subsequent reopening", () => {
  const history = [
    run(1, [fail, fail]),
    run(2, [pass]),
    run(3, [pass], { target: "two", verify: bug }),
    run(4, [pass], { verify: bug, exitCode: 1 }),
    run(5, [fail]),
    run(6, [pass], { verify: bug }),
    run(7, [fail]),
  ];
  const rows = timeline(history.reverse(), "reports").flatMap((r) => r.rows);
  assert.deepEqual(rows.map((r) => r.state).filter(Boolean), [
    "New",
    "Open",
    "Verified fixed",
    "Reopened",
  ]);
  assert.equal(metrics(rows).recurring, 2);
  assert.equal(metrics(rows).fixed, 1);
  assert.equal(metrics(rows).pass, 50);
});
test("replays and clean fixture controls never imply a fix", () => {
  const seed = { ...fail, kind: "confirmed", score: "detected" };
  const rows = timeline(
    [
      run(1, [seed, { ...seed, source: "case · independent browser replay" }]),
      run(2, [pass], { verify: bug }),
      run(3, [{ ...seed, finding: "BUG-AAAAABBBBB" }]),
    ],
    "reports",
  ).flatMap((r) => r.rows);
  assert.deepEqual(
    rows.map((x) => x.state),
    ["Reproduced", undefined, "Open"],
  );
  assert.equal(metrics(rows).planted, 2);
  assert.equal(metrics(rows).unexpected, 0);
});
test("unknown rates are distinct from zero and reviews do not dilute scored controls", () => {
  assert.equal(metrics([]).pass, null);
  assert.equal(metrics([]).falseRate, null);
  assert.equal(
    metrics(
      ["false alarm", "clean", "inconclusive"].map((outcome) => ({ outcome })),
    ).falseRate,
    50,
  );
});
test("untrusted report text cannot inject script or arbitrary links", () => {
  const html = renderAnalytics(
    [
      run(1, [
        {
          ...fail,
          name: "</script><script>alert(1)",
          finding: "../../file",
          evidence: "javascript:demo",
        },
      ]),
    ],
    "reports",
  );
  assert.equal(html.match(/<\/script>/g).length, 1);
  assert.doesNotMatch(html, /javascript:demo|\.\.\/\.\.\/file/);
});
test("offline rebuild handles missing data and malformed runs", (t) => {
  mkdirSync("reports", { recursive: true });
  const dir = mkdtempSync(resolve("reports", "analytics-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [id, data] of [
    ["bad", "{"],
    [
      "invalid",
      JSON.stringify({
        ...run(1, [pass]),
        id: "invalid",
        started: "invalid",
        findings: [],
      }),
    ],
  ]) {
    mkdirSync(resolve(dir, id));
    writeFileSync(resolve(dir, id, "summary.json"), data);
    writeFileSync(resolve(dir, id, "index.html"), "");
  }
  rebuild(dir);
  assert.match(
    readFileSync(resolve(dir, "analytics.html"), "utf8"),
    /Quality analytics/,
  );
});

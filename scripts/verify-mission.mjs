import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { browser } from "vibium";
import { startPractice } from "../framework/practice-server.mjs";
import { observeCase } from "../framework/bank/observe.mjs";
import { fixtureBuild } from "../framework/bank/build.mjs";
import { receiptResult } from "../framework/bank/receipt.mjs";
import { loadFinding, verdict } from "../framework/verification.mjs";
import { begin, record, finish, safe } from "../framework/reporting/report.mjs";

const root = begin(
  "Bug verification",
  "Local simulations · Vibium",
  resolve("reports", "verify-" + randomUUID()),
);
const { target, verify } = JSON.parse(
  readFileSync(resolve(root, "summary.json"), "utf8"),
);
const current = { target, verify, build: fixtureBuild() };
let practice, session, finding, result;
const attempts = [];
try {
  const [bug, run, ...extra] = process.argv.slice(2);
  if (extra.length)
    throw Error("Expected a defect ID and optionally an exploration run ID.");
  finding = loadFinding(resolve("reports"), bug, run);
  console.log("Replaying", bug, "from", finding.run);
  practice = await startPractice();
  session = await browser.start({ headless: true });
  const tab = await session.page();
  for (const n of [1, 2]) {
    const id = "case-" + n;
    try {
      const a = await observeCase({
        practice,
        root,
        tab,
        control: finding.control,
        bug: finding.seeded,
        id,
        replay: finding.replay,
        act: () => {},
        capture: true,
      });
      if (a.before.page !== finding.original.before.page)
        throw Error("Initial visible state differs from the original.");
      const { mismatch, reproduced } = receiptResult(
        finding.expected,
        finding.original,
        a,
      );
      const name = reproduced
        ? "Original symptom reproduced"
        : mismatch
          ? "Different discrepancy"
          : "Expected receipt observed";
      record(root, {
        kind: mismatch ? "issue" : "clean",
        name,
        source: "Attempt " + n,
        seeded: finding.seeded,
        capture: id,
        picture: a.picture,
        expected: finding.expected,
        actual:
          "After submission: " + a.observed + " / After reload: " + a.reloaded,
      });
      attempts.push(a);
    } catch (e) {
      attempts.push({ blocked: true });
      record(root, {
        kind: "issue",
        name: "Attempt blocked",
        source: "Attempt " + n,
        actual: safe(e.message),
      });
    }
  }
  result = verdict(finding, attempts, current);
} catch (e) {
  result = {
    status: "Blocked",
    reason: safe(e.message),
    valid: 0,
    matches: 0,
    blocked: 0,
  };
  record(root, {
    kind: "issue",
    name: "Verification unavailable",
    actual: result.reason,
  });
} finally {
  try {
    await session?.stop();
  } finally {
    practice?.close();
  }
}
const verification = { ...result, build: current.build };
if (finding)
  Object.assign(verification, {
    bug: finding.bug,
    run: finding.run,
    seeded: finding.seeded,
    task: finding.control.task,
    expected: finding.expected,
    original: safe(finding.original.observed),
    reload: safe(finding.original.reloaded),
    originalBuild: finding.build,
  });
console.log(
  result.status,
  result.matches + "/" + result.valid,
  "matching attempts.",
  result.reason,
);
process.exitCode =
  result.status === "Verified fixed"
    ? 0
    : result.status === "Still reproducible"
      ? 1
      : 2;
finish(root, process.exitCode, verification);

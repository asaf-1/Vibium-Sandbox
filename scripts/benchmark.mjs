import { receiptPage as page, saveReceipt } from "../framework/practice.mjs";
import { createServer } from "node:http";
import { randomInt, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { browser } from "vibium";
import { automatic } from "../framework/reporting/report.mjs";
import { simulation } from "../framework/reporting/simulation.mjs";

// Each pair of runs gets separate URLs, state and randomized presentation order.
const root = resolve("reports", "benchmark-" + Date.now());
mkdirSync(root, { recursive: true });
const local = process.argv.includes("--scripted");
const cleanOnly = local && process.argv.includes("--clean");
const report = automatic(
  cleanOnly
    ? "Local clean controls"
    : local
      ? "Local regression checks"
      : "Exploration benchmark",
  "Local simulation",
  root,
);
const batches = [];
for (const mode of local ? ["scripted"] : ["blind", "scripted"])
  for (const round of [1, 2]) {
    const cases = ["bill", "currency"].flatMap((journey) =>
      (cleanOnly ? [false] : [true, false]).map((bug) => ({
        journey,
        bug,
        path: "/" + randomUUID(),
        reads: 0,
      })),
    );
    for (let i = cases.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [cases[i], cases[j]] = [cases[j], cases[i]];
    }
    batches.push({ mode, round, cases });
  }
const all = batches.flatMap((b) => b.cases);
// Measure first page request to first receipt reload, excluding browser startup and report writing.
const server = createServer(async (req, res) => {
  const c = all.find((x) => x.path === req.url);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
  );
  if (!c) return res.writeHead(404).end();
  if (req.method === "GET") {
    c.started ??= performance.now();
    if (c.receipt && ++c.reads === 2)
      c.ms = Math.round(performance.now() - c.started);
    return res
      .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
      .end(page(c));
  }
  if (req.method !== "POST" || req.headers.origin !== origin || c.receipt)
    return res.writeHead(403).end();
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 100) return res.writeHead(413).end();
  }
  if (!saveReceipt(c, body))
    return res.writeHead(400).end("Check the requested date");
  res.writeHead(303, { Location: c.path }).end();
});
let origin;
await new Promise((done) => server.listen(0, "127.0.0.1", done));
origin = "http://127.0.0.1:" + server.address().port;
console.log(root);
for (const b of batches.filter((b) => b.mode === "blind"))
  console.log(
    b.round,
    b.cases.map((c) => origin + c.path),
  );

// The scripted runner only sees the URL and visible page. Use the same UI as the explorer.
const save = (name, data) =>
  writeFileSync(resolve(root, name + ".json"), JSON.stringify(data, null, 2), {
    flag: "wx",
  });
const normalize = (s) => s.replace(/\s+/g, " ").trim();
const bro = await browser.start({ headless: true });
try {
  const tab = await bro.page();
  for (const b of batches.filter((b) => b.mode === "scripted")) {
    const findings = [];
    for (const { path } of b.cases) {
      let calls = 0;
      const act = (fn) => {
        calls++;
        return fn();
      };
      const read = (css = "p[role=status]") =>
        act(async () => normalize(await (await tab.find({ css })).text()));
      await act(() => tab.go(origin + path));
      const bill = (await read("p")).includes("Checking");
      if (bill)
        await act(async () =>
          (
            await tab.find({ role: "textbox", name: "Due date YYYY-MM-DD" })
          ).fill("2027-01-15"),
        );
      await act(async () =>
        (
          await tab.find({
            role: "button",
            name: bill ? "Schedule payment" : "Apply German format",
          })
        ).click(),
      );
      const observed = await read();
      await act(() => tab.reload());
      const reloaded = await read();
      // Only the synthetic receipt contains known-safe screenshot content.
      const shot = resolve(
        root,
        "receipt-" + b.round + "-" + (findings.length + 1) + ".png",
      );
      writeFileSync(shot, await tab.screenshot());
      const expected = bill
        ? "City Power · Checking · $40.00 once · 2027-01-15"
        : "1.234,56 €";
      findings.push({
        observed,
        reloaded,
        expected,
        defect: observed !== expected || reloaded !== expected,
        calls,
      });
      if (local) {
        const item = b.cases[findings.length - 1];
        const mismatch = findings.at(-1).defect;
        const valid = [observed, reloaded].every(
          (s) => s === normalize(item.receipt),
        );
        const score = !valid
          ? "inconclusive"
          : item.bug
            ? mismatch
              ? "detected"
              : "missed"
            : mismatch
              ? "false alarm"
              : "clean";
        report(
          simulation(
            {
              mode: b.mode,
              round: b.round,
              case: findings.length,
              journey: item.journey,
              receipt: item.receipt,
              score,
            },
            shot,
          ),
        );
        if (mismatch || !valid || item.bug) process.exitCode = 1;
      }
    }
    save("scripted" + b.round, findings);
  }
} finally {
  await bro.stop();
}
if (!local)
  console.log("Scripted runs saved. Waiting for blind1.json and blind2.json.");
// Withhold assignments until both independent explorers have submitted all observations.
const deadline = Date.now() + 15 * 60 * 1000;
while (
  !local &&
  !["blind1", "blind2"].every((n) => existsSync(resolve(root, n + ".json")))
) {
  if (Date.now() > deadline) {
    server.close();
    throw Error("Missing blind findings");
  }
  await new Promise((done) => setTimeout(done, 500));
}
server.close();
const results = [];
for (const { mode, round, cases } of batches) {
  const reports = JSON.parse(
    readFileSync(resolve(root, mode + round + ".json"), "utf8"),
  );
  for (const [i, c] of cases.entries()) {
    const f = reports[i];
    const verified =
      c.reads >= 2 &&
      typeof f?.defect === "boolean" &&
      Number.isInteger(f.calls) &&
      f.calls > 0 &&
      f.calls <= 12 &&
      [f.observed, f.reloaded].every(
        (s) => typeof s === "string" && normalize(s) === normalize(c.receipt),
      );
    const score = !verified
      ? "inconclusive"
      : c.bug
        ? f.defect
          ? "detected"
          : "missed"
        : f.defect
          ? "false alarm"
          : "clean";
    results.push({
      mode,
      round,
      case: i + 1,
      journey: c.journey,
      bug: c.bug,
      score,
      ms: c.ms,
      calls: f?.calls,
      receipt: c.receipt,
    });
  }
}
save("score", results);
if (!local)
  for (const row of results) {
    report(
      simulation(
        row,
        row.mode === "scripted"
          ? resolve(root, "receipt-" + row.round + "-" + row.case + ".png")
          : undefined,
      ),
    );
  }
console.table(results);

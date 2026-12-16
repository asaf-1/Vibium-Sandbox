import { transferPage as render } from "../framework/practice.mjs";
import { createServer } from "node:http";
import { randomInt, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { automatic } from "../framework/reporting/report.mjs";
import { simulation } from "../framework/reporting/simulation.mjs";

// Keep assignment in memory until both independent findings are saved.
const root = resolve("reports", "hunt-" + Date.now());
mkdirSync(root, { recursive: true });
const report = automatic("Blind transfer hunt", "Local simulation", root);
const planted = randomInt(2);
const cases = ["A", "B"].map((id, i) => ({
  id,
  path: "/" + randomUUID(),
  extra: i === planted ? 100 : 0,
  events: [],
}));
// One synthetic transfer per URL. Refreshing the receipt never submits twice.
const server = createServer(async (req, res) => {
  const c = cases.find((x) => x.path === req.url);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
  );
  if (!c) return res.writeHead(404).end();
  if (req.method === "POST" && req.headers.origin === origin) {
    let data = "";
    for await (const chunk of req) {
      data += chunk;
      if (data.length > 100) return res.writeHead(413).end();
    }
    const input = new URLSearchParams(data).get("amount") ?? "";
    const amount = Math.round(Number(input) * 100);
    if (!/^\d+(\.\d{1,2})?$/.test(input) || amount < 1 || amount > 50000)
      return res.writeHead(400).end("Invalid amount");
    if (!c.events.length)
      c.events.push({
        amount,
        checking: 50000 - amount,
        savings: 10000 + amount + c.extra,
      });
    return res.writeHead(303, { Location: c.path }).end();
  }
  if (req.method !== "GET") return res.writeHead(405).end();
  res
    .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
    .end(render(c));
});
let origin;
server.listen(0, "127.0.0.1", () => {
  origin = "http://127.0.0.1:" + server.address().port;
  console.log(root);
  for (const c of cases) console.log(c.id, origin + c.path);
});
// Score the frozen verdicts against both the assignment and the transfer ledger.
const poll = setInterval(() => {
  if (!cases.every((c) => existsSync(resolve(root, c.id + ".json")))) return;
  clearInterval(poll);
  server.close();
  const results = cases.map((c) => {
    const finding = JSON.parse(
      readFileSync(resolve(root, c.id + ".json"), "utf8"),
    );
    const e = c.events[0];
    const valid =
      e?.amount === 2500 &&
      e.checking === 47500 &&
      e.savings === 12500 + c.extra;
    const supported =
      valid &&
      finding.before?.join() === "50000,10000" &&
      finding.after?.join() === [e.checking, e.savings].join() &&
      finding.expected?.join() === "47500,12500" &&
      finding.calls <= 12;
    const score = !supported
      ? "inconclusive"
      : c.extra
        ? finding.defect === true
          ? "detected"
          : "missed"
        : finding.defect === false
          ? "clean"
          : "false alarm";
    return {
      id: c.id,
      variant: c.extra ? "planted" : "clean",
      score,
      ledger: e,
      finding,
    };
  });
  writeFileSync(resolve(root, "score.json"), JSON.stringify(results, null, 2));
  for (const row of results) report(simulation(row));
  console.log(results);
}, 500);
setTimeout(
  () => {
    clearInterval(poll);
    server.close();
    process.exitCode = 1;
  },
  15 * 60 * 1000,
).unref();

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn } from "node:child_process";
import {
  rmSync,
  readFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
} from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { begin, record, finish } from "../framework/reporting/report.mjs";
import { simulation } from "../framework/reporting/simulation.mjs";

mkdirSync("reports", { recursive: true });
const root = mkdtempSync(resolve("reports", "report-check-"));
after(() => rmSync(root, { recursive: true, force: true }));
const load = (p) => readFileSync(p, "utf8");

// Keep the synthetic HTML and test data local. No bank is needed.
test("clean, repeated, escaped and redacted findings keep separate histories", () => {
  const a = begin("Synthetic QA", "Fixture", resolve(root, "one"));
  const entry = simulation({
    score: "detected",
    id: "B",
    ledger: { amount: 2500, checking: 47500, savings: 12600 },
    finding: { evidence: "demo@example.com <script> token=forbidden" },
  });
  record(a, entry);
  assert.equal(readdirSync(resolve(a, "defects")).length, 1);
  record(a, entry);
  finish(a, 1);
  const earlier = load(resolve(a, "index.html"));
  assert.match(earlier, /2 separate cases/);
  const summary = load(resolve(a, "summary.json"));
  assert.match(summary, /Savings received \$26/);
  assert.match(summary, /from \$600 to \$601/);
  assert.equal(JSON.parse(summary).findings.length, 1);
  assert.doesNotMatch(summary, /forbidden|demo@example/);
  const b = begin("Clean", "Fixture", resolve(root, "two"));
  record(b, { name: "<script>bad()</script>", kind: "clean" });
  finish(b, 0);
  assert.doesNotMatch(load(resolve(b, "index.html")), /<script>/);
  assert.match(load(resolve(b, "index.html")), /No product defects/);
  assert.equal(readdirSync(resolve(b, "defects")).length, 0);
  assert.equal(load(resolve(a, "index.html")), earlier);
  assert.match(load(resolve(root, "history.html")), /one\/index.html/);
  assert.match(load(resolve(root, "history.html")), /two\/index.html/);
});

// Run the real test fixture against a temporary loopback title page and health endpoint.
test("smoke preserves exit codes and distinguishes assertions from unavailable services", async (t) => {
  let mode;
  const server = createServer((req, res) => {
    if (req.url.includes("health"))
      return res.writeHead(mode === "issue" ? 503 : 200).end();
    res
      .writeHead(200, { "Content-Type": "text/html" })
      .end(
        "<title>" +
          (mode === "clean" ? "Sandbox Bank" : "Test page") +
          "</title><p>Local QA fixture</p>",
      );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  for (mode of ["suspected", "clean", "issue"]) {
    const child = spawn(
      process.execPath,
      [
        "scripts/suite.mjs",
        "Smoke verification",
        "--test",
        "tests/e2e/sanity/smoke.spec.ts",
      ],
      {
        windowsHide: true,
        env: {
          ...process.env,
          NODE_TEST_CONTEXT: undefined,
          VIBIUM_REPORT_ROOT: root,
          TARGET_URL: "http://127.0.0.1:" + server.address().port + "/app",
          HEADLESS: "true",
          REPORT_DIR: root,
          ARTIFACT_DIR: root,
        },
      },
    );
    let out = "";
    for (const stream of [child.stdout, child.stderr])
      stream.on("data", (chunk) => (out += chunk));
    const [code] = await once(child, "close");
    assert.equal(code, mode === "clean" ? 0 : 1, out);
    const folder = fileURLToPath(
      new URL(".", out.match(/QA report  (file:[^\r\n]+)/)[1]),
    );
    const data = JSON.parse(load(resolve(folder, "summary.json")));
    assert.equal(data.checks[0].kind, mode, out);
    assert.equal(data.findings.length, mode === "suspected" ? 1 : 0);
    assert.equal(data.exitCode, code);
  }
});

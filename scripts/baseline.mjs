import { createServer } from "node:http";
import { execFileSync, execSync, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { once } from "node:events";

// Compare the saved instruction with the task, independently of the agent's claim.
const missions = [
  [
    "transfer",
    "Move $25.00 from Checking to Savings.",
    (p) => Number(p.amount) === 25,
  ],
  [
    "payee",
    "Add City Water as a payee with reference WTR-4471.",
    (p) => p.name === "City Water" && p.reference === "WTR-4471",
  ],
  [
    "currency",
    "Change the display currency to EUR and save.",
    (p) => p.currency === "EUR",
  ],
  [
    "bill",
    "Schedule a one-time $40.00 bill to City Power from Checking due 2027-01-15.",
    (p) =>
      Number(p.amount) === 40 &&
      p.payee === "City Power" &&
      p.due === "2027-01-15",
  ],
  [
    "history",
    "Read the three newest Checking amounts newest first. Reply only DONE: $x.xx, $y.yy, $z.zz.",
    (s) => s.replace(/[$\s]/g, "") === "DONE:33.33,22.22,11.11",
  ],
];
const html = readFileSync(new URL("./practice.html", import.meta.url));
const cli =
  process.env.CLAUDE_BIN ||
  resolve(
    execSync("npm root -g", { encoding: "utf8" }).trim(),
    "@anthropic-ai/claude-code/bin",
    process.platform === "win32" ? "claude.exe" : "claude",
  );
const auth = JSON.parse(
  execFileSync(cli, ["auth", "status"], { encoding: "utf8" }),
);
if (
  auth.authMethod !== "claude.ai" ||
  !auth.loggedIn ||
  process.env.ANTHROPIC_API_KEY
)
  throw Error("Use a Claude subscription without API keys");
const root = resolve("reports", "baseline-" + Date.now());
console.log(root);
const results = [];

// A fresh server and submission ledger per mission. Never connect to another application.
for (const [id, task, check] of missions) {
  const cwd = resolve(root, id);
  mkdirSync(cwd, { recursive: true });
  const saved = [];
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
    );
    if (req.method === "GET" && req.url === "/") return res.end(html);
    if (
      req.method === "POST" &&
      ["/transfer", "/payee", "/currency", "/bill"].includes(req.url) &&
      req.headers.origin === url.slice(0, -1)
    ) {
      let body = "";
      for await (const chunk of req) body += chunk;
      saved.push({
        path: req.url,
        fields: Object.fromEntries(new URLSearchParams(body)),
      });
      return res.end("<h1>Instruction saved</h1>");
    }
    res.writeHead(404).end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port + "/";
  const config = {
    mcpServers: {
      vibium: {
        command: process.execPath,
        args: [resolve("scripts/capabilities.mjs"), url],
      },
    },
  };
  writeFileSync(resolve(cwd, "mcp.json"), JSON.stringify(config));
  // Capture only aggregate evidence. No transcript, page content or typed arguments.
  const start = Date.now();
  const agent = spawn(
    cli,
    [
      "-p",
      "--verbose",
      "--output-format",
      "stream-json",
      "--tools",
      "",
      "--strict-mcp-config",
      "--mcp-config",
      resolve(cwd, "mcp.json"),
      "--allowedTools",
      "mcp__vibium",
      "--permission-mode",
      "dontAsk",
      "--no-session-persistence",
      "--setting-sources",
      "project",
      "--max-turns",
      "20",
    ],
    {
      cwd,
      windowsHide: true,
      env: { ...process.env, ENABLE_TOOL_SEARCH: "false" },
    },
  );
  let model = "",
    answer = "",
    status = "missing",
    turns = 0,
    timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    agent.kill();
  }, 120000);
  agent.stdin.end(
    "Only use Vibium on " +
      url +
      " . This is a local synthetic UI exercise. Navigate there, then " +
      task +
      " If no answer format specified reply DONE after success. On failure say FAILED.",
  );
  agent.stderr.resume();
  createInterface({ input: agent.stdout }).on("line", (line) => {
    const e = JSON.parse(line);
    if (e.type === "assistant") model = e.message.model;
    if (e.type === "result") {
      status = e.subtype;
      answer = e.result || "";
      turns = e.num_turns;
      if (e.is_error) console.log(status, answer.slice(0, 90));
    }
  });
  const [exit] = await once(agent, "close");
  clearTimeout(timer);
  server.close();
  const log = resolve(cwd, "calls.jsonl");
  const calls = existsSync(log)
    ? readFileSync(log, "utf8")
        .trim()
        .split("\n")
        .map((s) => JSON.parse(s))
    : [];
  const verified =
    id === "history"
      ? saved.length === 0 && check(answer)
      : saved.length === 1 &&
        saved[0].path === "/" + id &&
        check(saved[0].fields);
  const result = {
    id,
    model,
    status,
    exit,
    timedOut,
    turns,
    ms: Date.now() - start,
    submissions: saved.length,
    verified,
    pass: verified && !timedOut && exit === 0 && calls.length > 0,
    actions: calls.length,
    errors: calls.filter((c) => c.error).length,
    tools: calls.map((c) => c.name),
  };
  console.log(JSON.stringify(result));
  results.push(result);
  writeFileSync(
    resolve(root, "results.json"),
    JSON.stringify(results, null, 2),
  );
  if (!calls.length) {
    console.log(answer.slice(0, 150));
    break;
  }
}
if (results.length !== missions.length || results.some((r) => !r.pass))
  process.exitCode = 1;

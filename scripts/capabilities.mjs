import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";

// Inventory the installed server without opening a browser.
const modules = resolve(
  dirname(createRequire(import.meta.url).resolve("vibium")),
  "../..",
);
const exe = resolve(
  modules,
  "@vibium",
  process.platform + "-" + process.arch,
  "bin",
  process.platform === "win32" ? "vibium.exe" : "vibium",
);
const origin = process.argv[2];
if (origin && !/^http:\/\/127\.0\.0\.1:\d+\/$/.test(origin))
  throw Error("Expected a loopback fixture URL");
const server = spawn(exe, ["mcp", "--headless"], {
  windowsHide: true,
  stdio: ["pipe", "pipe", "inherit"],
});
const send = (message) => server.stdin.write(JSON.stringify(message) + "\n");
if (!origin) {
  const timer = setTimeout(() => {
    server.kill();
    process.exitCode = 1;
  }, 10000);
  send({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "inventory", version: "1" },
    },
  });
  let version;
  createInterface({ input: server.stdout }).on("line", (line) => {
    const msg = JSON.parse(line);
    if (msg.error) throw Error(msg.error.message);
    if (msg.id === 1) {
      version = msg.result.serverInfo.version;
      send({ jsonrpc: "2.0", method: "notifications/initialized" });
      send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    }
    if (msg.id === 2) {
      const tools = msg.result.tools;
      mkdirSync("reports", { recursive: true });
      writeFileSync(
        "reports/capabilities.json",
        JSON.stringify({ version, tools }, null, 2),
      );
      console.log(
        version,
        tools.length,
        tools.map((t) => t.name.replace("browser_", "")).join(" "),
      );
      clearTimeout(timer);
      server.stdin.end();
    }
  });
}
// In mission mode, expose only UI interactions on the disposable loopback page.
else {
  const allowed = new Set(
    "navigate click fill select press a11y_tree get_text get_value get_attribute get_title is_visible reload"
      .split(" ")
      .map((n) => "browser_" + n),
  );
  const calls = new Map();
  let count = 0;
  const reply = (msg) => console.log(JSON.stringify(msg));
  createInterface({ input: process.stdin })
    .on("line", (line) => {
      const msg = JSON.parse(line);
      const { method, params, id } = msg;
      if (method === "tools/call") {
        const { name, arguments: args } = params;
        if (
          ++count > 40 ||
          !allowed.has(name) ||
          (name === "browser_navigate" && args.url !== origin)
        ) {
          reply({
            jsonrpc: "2.0",
            id,
            result: {
              isError: true,
              content: [
                {
                  type: "text",
                  text: "Outside fixture scope or action budget",
                },
              ],
            },
          });
          return;
        }
        calls.set(id, name);
      } else if (
        ![
          "initialize",
          "notifications/initialized",
          "ping",
          "tools/list",
        ].includes(method)
      ) {
        if (id !== undefined)
          reply({
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: "Unsupported" },
          });
        return;
      }
      send(msg);
    })
    .on("close", () => server.stdin.end());
  createInterface({ input: server.stdout }).on("line", (line) => {
    const msg = JSON.parse(line);
    if (msg.result?.tools)
      msg.result.tools = msg.result.tools.filter((t) => allowed.has(t.name));
    if (calls.has(msg.id)) {
      const entry = {
        name: calls.get(msg.id),
        error: Boolean(msg.error || msg.result?.isError),
      };
      appendFileSync("calls.jsonl", JSON.stringify(entry) + "\n");
      calls.delete(msg.id);
    }
    reply(msg);
  });
}

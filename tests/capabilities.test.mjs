import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

// Check scope and budget without opening a browser or invoking an agent.
test(
  "fixture MCP offers only approved tools and blocks out-of-scope calls",
  { timeout: 10000 },
  async (t) => {
    const url = "http://127.0.0.1:49301/";
    const child = spawn(process.execPath, ["scripts/capabilities.mjs", url], {
      windowsHide: true,
    });
    t.after(() => child.stdin.end());
    const lines = createInterface({ input: child.stdout })[
      Symbol.asyncIterator
    ]();
    let seq = 0;
    const send = (method, params, id) =>
      child.stdin.write(
        JSON.stringify({ jsonrpc: "2.0", method, params, id }) + "\n",
      );
    async function request(method, params) {
      send(method, params, ++seq);
      const msg = JSON.parse((await lines.next()).value);
      assert.equal(msg.id, seq);
      return msg.result;
    }
    await request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "scope-test", version: "1" },
    });
    send("notifications/initialized", {});
    const { tools } = await request("tools/list", {});
    assert.deepEqual(
      tools.map((x) => x.name).sort(),
      "navigate click fill select press a11y_tree get_text get_value get_attribute get_title is_visible reload"
        .split(" ")
        .map((x) => "browser_" + x)
        .sort(),
    );
    const blocked = async (name, args) => {
      const result = await request("tools/call", { name, arguments: args });
      assert.equal(result.isError, true);
      assert.match(result.content[0].text, /Outside fixture scope/);
    };
    await blocked("browser_get_cookies", {});
    for (let i = 1; i < 40; i++)
      await blocked("browser_navigate", { url: url + "other" });
    await blocked("browser_get_title", {});
  },
);

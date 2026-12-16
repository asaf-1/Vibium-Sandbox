import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

// Use ChatGPT sign-in only. No provider keys, shell tools or external integrations.
export function codexSession(dir, recordUsage = () => {}) {
  const cli =
    process.env.VIBIUM_CODEX_BIN ||
    process.env.CODEX_APP_RUNTIME_CLI_PATH ||
    (process.platform === "win32" ? "codex.exe" : "codex");
  const env = { ...process.env };
  for (const key of ["OPENAI_API_KEY", "CODEX_API_KEY", "ANTHROPIC_API_KEY"])
    delete env[key];
  function run(args, input) {
    return spawnSync(cli, args, {
      input,
      cwd: dir,
      encoding: "utf8",
      timeout: 90000,
      windowsHide: true,
      maxBuffer: 2097152,
      env,
    });
  }
  const help = run(["exec", "--help"]);
  if (!help.stdout?.includes("--ignore-user-config"))
    throw Error(
      "A recent Codex CLI with --ignore-user-config is required. Set VIBIUM_CODEX_BIN to the Desktop CLI path.",
    );
  const auth = run(["login", "status"]);
  if (
    auth.status !== 0 ||
    !/logged in using chatgpt/i.test(auth.stdout + auth.stderr)
  )
    throw Error("Codex needs a ChatGPT sign-in.");
  let count = 0;
  return (instruction, properties) => {
    if (++count > 12) throw Error("Codex decision budget exhausted.");
    const schema = join(dir, "response-schema.json");
    writeFileSync(
      schema,
      JSON.stringify({
        type: "object",
        properties,
        required: Object.keys(properties),
        additionalProperties: false,
      }),
    );
    const result = run(
      [
        "exec",
        "--ignore-user-config",
        "--disable",
        "shell_tool",
        "--disable",
        "apps",
        "--disable",
        "plugins",
        "--disable",
        "multi_agent",
        "-c",
        'web_search="disabled"',
        "--sandbox",
        "read-only",
        "--ephemeral",
        "--json",
        "--output-schema",
        schema,
        "-",
      ],
      "You are a blind browser tester. Use only the supplied UI observations. Never call tools, inspect files, or infer hidden test cases. Return only the requested JSON. " +
        instruction,
    );
    if (result.error || result.status !== 0)
      throw Error(
        result.error?.code === "ETIMEDOUT"
          ? "Codex decision timed out."
          : "Codex could not complete the decision. Check CLI sign-in, connectivity and usage limits.",
      );
    const events = result.stdout
      .trim()
      .split(/\r?\n/)
      .map((s) => JSON.parse(s));
    recordUsage(events.findLast((e) => e.type === "turn.completed")?.usage);
    const items = events
      .filter((e) => e.type === "item.completed")
      .map((e) => e.item);
    if (items.some((i) => !["agent_message", "reasoning"].includes(i.type)))
      throw Error("Unexpected activity in the blind session.");
    const answer = items.findLast((i) => i.type === "agent_message");
    if (!answer) throw Error("Codex returned no usable verdict.");
    return JSON.parse(answer.text);
  };
}

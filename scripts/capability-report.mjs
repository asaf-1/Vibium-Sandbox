import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// Summarize completed calls alongside the server inventory, including unused tools.
const dir = resolve(process.argv[2]);
const runs = JSON.parse(readFileSync(resolve(dir, "results.json"), "utf8"));
const { version, tools } = JSON.parse(
  readFileSync("reports/capabilities.json", "utf8"),
);
const calls = runs.flatMap((run) => run.tools);
const errors = new Map();
for (const run of runs) {
  if (!run.actions) continue;
  const log = readFileSync(resolve(dir, run.id, "calls.jsonl"), "utf8");
  for (const line of log.trim().split("\n").slice(0, run.actions)) {
    const { name, error } = JSON.parse(line);
    if (error) errors.set(name, (errors.get(name) ?? 0) + 1);
  }
}
const lines = [
  "# Vibium " + version + " · Local mission results",
  "",
  "One agent attempt per task. A pass means one correct form submission or an exact ordered answer. No bank was involved.",
  "",
  "| Mission | Model | Passed | Seconds | Calls | Tool errors |",
  "|---|---|---|---:|---:|---:|",
];
for (const run of runs)
  lines.push(
    [
      "",
      run.id,
      run.model,
      run.pass ? "Yes" : "No",
      (run.ms / 1000).toFixed(1),
      run.actions,
      run.errors,
      "",
    ].join(" | ").trim(),
  );
lines.push(
  "",
  new Set(calls).size +
    " distinct tools used across " +
    calls.length +
    " calls. The server advertised " +
    tools.length +
    " tools. Only 12 UI tools were offered to the agent.",
  "",
  "Budget per mission was 120 seconds and 40 calls. The CLI turn setting is advisory. Reported turns can exceed it.",
  "",
  "## Tool catalogue",
  "",
  "Descriptions are from the installed MCP server. Zero calls means untested.",
  "",
  "| Tool | Calls | Errors | Description |",
  "|---|---:|---:|---|",
);
const count = (name) => calls.filter((x) => x === name).length;
for (const { name, description } of tools.sort(
  (a, b) => count(b.name) - count(a.name) || a.name.localeCompare(b.name),
)) {
  const first = description
    .split(/\.\s/)[0]
    .replaceAll("<", "&lt;").replaceAll("|", "&#124;")
    .replace(/\s+/g, " ");
  lines.push(`| ${name} | ${count(name)} | ${errors.get(name) ?? 0} | ${first} |`);
}
writeFileSync(resolve(dir, "review.md"), lines.join("\n") + "\n");

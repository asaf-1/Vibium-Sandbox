import { objective } from "../benchmark-reports.mjs";
import { readdirSync } from "node:fs";
import { explorationScope } from "../exploration-mission.mjs";
import { planningContext } from "../mission.mjs";
import { loadFinding } from "../verification.mjs";
import { resolve } from "node:path";

export function catalog(history) {
  const runs = history.filter(
    (r) => !r.review && r.total > 0 && /^[a-z]+-[\w-]+$/i.test(r.id),
  );
  const bugs = runs.flatMap((r) =>
    r.bugs.map((b) => ({ ...b, run: r.id, date: r.date })),
  );
  let imports = [];
  try {
    imports = readdirSync("artifacts/imports", { withFileTypes: true })
      .filter((f) => f.isFile() && /^[a-zA-Z0-9_-]+\.json$/.test(f.name))
      .map((f) => f.name);
  } catch {}
  return {
    runs: runs.map(({ id, title, date, status }) => ({
      id,
      title,
      date,
      status,
    })),
    bugs,
    imports,
  };
}

// The browser selects a supported operation. Script names and flags are fixed here.
export function command(input, choices) {
  const { mode, text, run, bug, file } = input;
  if (mode === "benchmark") {
    planningContext(explorationScope(objective));
    return [
      mode,
      "Three-workflow benchmark",
      "",
      6,
      "explore",
      "--mission",
      objective,
    ];
  }
  if (mode === "exploration") {
    const scope = explorationScope(text);
    planningContext(scope);
    return [
      mode,
      "Explore · " + scope.journeys.join(", "),
      "",
      scope.journeys.length * 2,
      "explore",
      "--mission",
      text,
    ];
  }
  if (
    mode === "verify" &&
    choices.bugs.some((b) => b.run === run && b.id === bug)
  ) {
    loadFinding(resolve("reports"), bug, run);
    return [mode, "Verify " + bug, "", 2, "verify-mission", bug, run];
  }
  if (mode === "investigate") {
    if (file && choices.imports.includes(file))
      return [
        mode,
        "Investigate " + file,
        "",
        1,
        "investigate",
        "--import",
        file,
      ];
    if (!file && choices.runs.some((r) => r.id === run))
      return [mode, "Investigate " + run, "", 1, "investigate", run];
  }
  throw Error("Choose an available local report or finding.");
}
export async function readRequest(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2048) throw Error("Request too large.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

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
  if (mode === "liveBenchmark") {
    if (Object.keys(input).length !== 1)
      throw Error("Live benchmark settings are fixed.");
    return [mode, "Sandbox Bank readiness benchmark", "", 3, "bank-benchmark"];
  }
  if (mode === "visual") {
    if (Object.keys(input).length !== 1)
      throw Error("Visual settings are fixed.");
    return [mode, "Sandbox Bank visual checks", "", 4, "bank-visual"];
  }
  if (mode === "liveExplore") {
    if (
      Object.keys(input).length !== 2 ||
      !["limits", "drafts", "discover"].includes(input.goal)
    )
      throw Error("Choose a supported live goal.");
    if (input.goal === "discover")
      return [
        "discover",
        "Sandbox Bank discovery",
        "",
        9,
        "bank-explore",
        "discover",
      ];
    return [
      mode,
      "Sandbox Bank exploration",
      "",
      9,
      "bank-explore",
      input.goal,
    ];
  }
  if (mode === "regression") {
    if (Object.keys(input).length !== 1)
      throw Error("Live regression settings are fixed.");
    return [mode, "Sandbox Bank regression", "", 13, "bank-regression"];
  }
  if (mode === "transfer") {
    if (Object.keys(input).length !== 1)
      throw Error("Transfer settings are fixed.");
    return [mode, "Sandbox Bank own-account transfer", "", 9, "bank-transfer"];
  }
  if (mode === "session") {
    if (Object.keys(input).length !== 1)
      throw Error("Session checks use generated credentials only.");
    return [mode, "Sandbox Bank customer session", "", 5, "bank-session"];
  }
  if (mode === "bank") {
    if (Object.keys(input).length !== 1)
      throw Error("The bank check accepts no options.");
    return [mode, "Sandbox Bank connection", "", 2, "bank-connect"];
  }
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

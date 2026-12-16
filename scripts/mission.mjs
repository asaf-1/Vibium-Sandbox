import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { codexSession } from "../framework/explorer.mjs";
import {
  missionScope,
  planningContext,
  validatePlan,
} from "../framework/mission.mjs";

const dir = resolve("reports", "mission-" + randomUUID());
mkdirSync(dir, { recursive: true });
const record = {
  started: new Date().toISOString(),
  status: "Blocked",
  actionsExecuted: 0,
  decisions: 0,
};
try {
  const scope = missionScope(process.argv.slice(2).join(" "));
  record.scope = scope;
  const { prompt, properties, sources } = planningContext(scope);
  record.sources = sources;
  const ask = codexSession(dir);
  record.decisions++;
  const answer = ask(prompt, properties);
  record.plan = validatePlan(scope, answer);
  record.status = "Plan validated";
  console.log(
    "Validated local bank plan · " +
      scope.mode +
      " · " +
      scope.skills.join(", "),
  );
  for (const item of record.plan)
    console.log(item.journey, JSON.stringify(item.expected));
} catch (error) {
  record.reason =
    error instanceof SyntaxError
      ? "Invalid structured response."
      : error.message;
  console.error("Planning blocked. " + record.reason);
  process.exitCode = 1;
} finally {
  record.finished = new Date().toISOString();
  const file = resolve(dir, "plan.json");
  writeFileSync(file, JSON.stringify(record, null, 2) + "\n");
  console.log(
    "No browser actions executed. Plan record  " + pathToFileURL(file).href,
  );
}

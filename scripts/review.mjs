import { automatic } from "../framework/reporting/report.mjs";
import { simulation } from "../framework/reporting/simulation.mjs";
import { readFileSync } from "node:fs";
import { resolve, basename } from "node:path";

// Replay saved scores without starting an agent or contacting the original target.
const report = automatic("Evidence review", "Replay of local simulations");
if (!process.argv[2]) throw Error("Supply one or more scored run directories");
for (const path of process.argv.slice(2)) {
  const rows = JSON.parse(readFileSync(resolve(path, "score.json"), "utf8"));
  for (const row of rows) {
    const shot = resolve(
      path,
      "receipt-" + row.round + "-" + row.case + ".png",
    );
    const entry = simulation(row, row.mode === "scripted" ? shot : undefined);
    entry.source = basename(path) + " · " + entry.source;
    report(entry);
  }
}

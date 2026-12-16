import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { begin, rebuild } from "../framework/reporting/report.mjs";
import { investigate, investigateImport } from "../framework/investigation.mjs";
import { page, esc } from "../framework/reporting/view.mjs";

function save(result) {
  const dir = begin(
    "Failure investigation",
    "Offline evidence review",
    resolve("reports", "investigate-" + randomUUID()),
  );
  const file = resolve(dir, "summary.json");
  const summary = JSON.parse(readFileSync(file, "utf8"));
  Object.assign(summary, {
    finished: new Date().toISOString(),
    exitCode: 0,
    status: result.label,
    investigation: result,
  });
  const rows = [
    ["Source", result.suite + " · " + result.run + " · " + result.environment],
    ["Checks reviewed", String(result.checkCount)],
    ["Recorded runtime", result.runtime],
    [
      "Source exit code",
      result.exitCode == null ? "" : String(result.exitCode),
    ],
    ["Confidence", result.confidence],
    ["Reason", result.reason],
    [
      "Last passing check before this result",
      result.lastPass || "None recorded",
    ],
    [
      "First relevant check",
      result.position ? "#" + result.position + " · " + result.check : "None",
    ],
    ["Context", result.context],
    ["Expected", result.expected],
    ["Observed", result.actual],
    ["Comparison", result.comparison],
    ["Planted observations", String(result.planted)],
    ["Tests recovered on retry", result.retries?.toString()],
    ["Next diagnostic", result.next],
  ].filter(([, v]) => v);
  const html = page(
    summary.title,
    '<a href="../history.html">Run history ↗</a></nav><header><h1>' +
      esc(result.label) +
      "</h1></header><p>Evidence review only · No tests rerun</p><article>" +
      rows
        .map(
          ([k, v]) =>
            '<div class="entry"><b>' + k + "</b><p>" + esc(v) + "</p></div>",
        )
        .join("") +
      "</article><article>" +
      result.links
        .map(
          ([label, path]) =>
            '<a href="../' + esc(path) + '">' + esc(label) + "</a> · ",
        )
        .join("") +
      '<a href="summary.md">Markdown</a> · <a href="summary.json">JSON</a></article>',
  );
  const md = (v) =>
    String(v)
      .replaceAll("\\", "\\\\")
      .replace(/[<>*_\[\]#|`]/g, "\\$&");
  const markdown = [
    "# " + result.label,
    "Evidence review only. No tests rerun.",
    ...rows.map(([k, v]) => "**" + k + "** — " + md(v)),
    ...result.links.map(
      ([label, path]) => "[" + md(label) + "](../" + path + ")",
    ),
  ].join("\n\n");
  writeFileSync(file, JSON.stringify(summary, null, 2));
  writeFileSync(resolve(dir, "summary.md"), markdown + "\n");
  writeFileSync(resolve(dir, "index.html"), html);
  rebuild(resolve("reports"), true);
  console.log(
    result.label +
      " · " +
      result.confidence +
      " confidence\n" +
      result.reason +
      "\n" +
      result.next +
      "\n" +
      pathToFileURL(resolve(dir, "index.html")).href,
  );
}
try {
  const [id, file, ...extra] = process.argv.slice(2);
  if (!id || extra.length || (id !== "--import" && file))
    throw Error("Use a run ID or --import filename.json");
  save(
    id === "--import"
      ? investigateImport(resolve("artifacts/imports"), file)
      : investigate(resolve("reports"), id),
  );
} catch (e) {
  console.error(
    "Investigation blocked. " +
      (e instanceof TypeError
        ? "Unsupported or incomplete report structure."
        : e.message),
  );
  process.exitCode = 2;
}

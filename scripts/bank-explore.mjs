import { resolve } from "node:path";
import { discover, priorInputs } from "../framework/bank/discovery.mjs";
import { browser } from "vibium";
import { codexSession } from "../framework/explorer.mjs";
import {
  begin,
  record,
  finish,
  readHistory,
} from "../framework/reporting/report.mjs";
import { environment } from "../framework/bank/live-coverage.mjs";
import { sessionChecks, steps } from "../framework/bank/session.mjs";
import { explore, goals } from "../framework/bank/explore.mjs";

const goal = process.argv[2] ?? "limits";
const discovery = goal === "discover";
if (process.argv.length > 3 || (!discovery && !Object.hasOwn(goals, goal)))
  throw Error("Choose discover, limits or drafts.");
const dir = begin(
  discovery ? "Sandbox Bank discovery" : "Sandbox Bank exploration",
  environment,
);
let bro,
  stage = "Check Codex availability",
  calls = 0;
function report(
  name,
  expected,
  actual,
  ok = true,
  actions = [],
  blocked = false,
  detail = "",
) {
  record(dir, {
    name,
    expected,
    actual,
    kind: blocked ? "issue" : ok ? "clean" : "suspected",
    source: "Vibium live exploration",
    detail:
      (discovery ? "Multi-page discovery" : goals[goal]) +
      " Codex decisions: " +
      calls +
      ". " +
      detail,
    steps: actions,
    key: "live-explore-" + name.replace(/trial \d+/, "trial"),
    impact: discovery
      ? "A draft, loan quote or balance may be inconsistent before submission."
      : "The displayed draft or available balance may be incorrect before confirmation.",
  });
  if (!ok) process.exitCode = blocked ? 2 : 1;
  console.log(name, ok ? "passed" : "review");
}
try {
  const prior = discovery ? priorInputs(readHistory(resolve(dir, ".."))) : null;
  const ask = codexSession(dir, () => calls++);
  stage = "Start Chrome and register a customer";
  bro = await browser.start({ headless: true });
  const page = await bro.page();
  await page.setViewport({ width: discovery ? 1440 : 1280, height: 900 });
  await sessionChecks(
    page,
    (i) => {
      report(steps[i][0], steps[i][1], steps[i][1]);
      stage = steps[i + 1]?.[0] ?? "Close browser";
    },
    async (p) => {
      stage = "Explore live transfer drafts";
      if (discovery)
        await discover(
          p,
          ask,
          report,
          (name) => {
            stage = name;
          },
          prior,
        );
      else await explore(p, ask, goal, report);
      stage = "End the session";
    },
  );
} catch (error) {
  const reason =
    /^(Codex |A recent Codex CLI|Unexpected activity in the blind session)/.test(
      error.message,
    )
      ? error.message
      : "The browser could not verify this step. A disposable customer may remain.";
  report(
    stage,
    discovery
      ? "Complete four workflows within eight decisions."
      : "Complete the live workflow within three decisions.",
    reason + " No automatic retry or fallback.",
    false,
    [],
    true,
  );
} finally {
  try {
    await bro?.stop();
  } finally {
    finish(dir, process.exitCode ?? 0);
  }
}

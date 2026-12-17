import { browser } from "vibium";
import { codexSession } from "../framework/explorer.mjs";
import { begin, record, finish } from "../framework/reporting/report.mjs";
import { environment } from "../framework/bank/live-coverage.mjs";
import { sessionChecks, steps } from "../framework/bank/session.mjs";
import { explore, goals } from "../framework/bank/explore.mjs";

const goal = process.argv[2] ?? "limits";
if (process.argv.length > 3 || !Object.hasOwn(goals, goal))
  throw Error("Choose limits or drafts.");
const dir = begin("Sandbox Bank exploration", environment);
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
) {
  record(dir, {
    name,
    expected,
    actual,
    kind: blocked ? "issue" : ok ? "clean" : "suspected",
    source: "Vibium live exploration",
    detail: goals[goal] + " Codex decisions: " + calls,
    steps: actions,
    key: "live-explore-" + name.replace(/trial \d+/, "trial"),
    impact:
      "The displayed draft or available balance may be incorrect before confirmation.",
  });
  if (!ok) process.exitCode = blocked ? 2 : 1;
  console.log(name, ok ? "passed" : "review");
}
try {
  const ask = codexSession(dir, () => calls++);
  stage = "Start Chrome and register a customer";
  bro = await browser.start({ headless: true });
  const page = await bro.page();
  await page.setViewport({ width: 1280, height: 900 });
  await sessionChecks(
    page,
    (i) => {
      report(steps[i][0], steps[i][1], steps[i][1]);
      stage = steps[i + 1]?.[0] ?? "Close browser";
    },
    async (p) => {
      stage = "Explore live transfer drafts";
      await explore(p, ask, goal, report);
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
    "Complete the live workflow within three decisions.",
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

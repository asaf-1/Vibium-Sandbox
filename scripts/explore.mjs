import { randomInt } from "node:crypto";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
import { browser } from "vibium";
import { startPractice } from "../framework/practice-server.mjs";
import { automatic } from "../framework/reporting/report.mjs";
import { simulation } from "../framework/reporting/simulation.mjs";
import { codexSession } from "../framework/explorer.mjs";
import { generate, verify } from "../framework/regressions.mjs";

const root = resolve("reports", "explore-" + Date.now());
const publish = automatic(
  "Codex exploration",
  "Local simulations · Vibium",
  root,
);
const text = { type: "string" };
const missions = {
  transfer: "Move $25.00 from Checking to Savings.",
  bill: "Schedule the displayed payment for 2027-01-15.",
  currency: "Apply German currency formatting.",
};
const normalize = (s) => s.replace(/\s+/g, " ").trim();

let practice;

// The model can only choose visible form controls. It never supplies code, selectors or URLs.
async function attempt(tab, ask, journey, bug, id, replay) {
  const { url, state: c, release } = practice.open(journey, bug);
  await tab.go(url);
  const before = await tab.evaluate(() => ({
    page: document.body.innerText,
    fields: [...document.querySelectorAll("label")].map((l) => l.innerText),
    buttons: [...document.querySelectorAll("button")].map((b) => b.innerText),
  }));
  const task = missions[journey];
  const plan =
    replay ??
    ask(
      task +
        " Choose the exact field label and value (both empty strings if none), exact button name and describe the expected outcome before submitting. UI: " +
        JSON.stringify(before),
      { field: text, value: text, button: text, expected: text },
    );
  if (
    !before.buttons.includes(plan.button) ||
    !plan.expected ||
    (before.fields.length
      ? !before.fields.includes(plan.field) ||
        !["25", "25.00", "2027-01-15"].includes(plan.value)
      : plan.field !== "" || plan.value !== "")
  )
    throw Error("The proposed action did not match the visible controls.");
  if (plan.field)
    await (
      await tab.find({ role: "textbox", name: plan.field }, { timeout: 3000 })
    ).fill(plan.value);
  await (
    await tab.find({ role: "button", name: plan.button }, { timeout: 3000 })
  ).click();
  const read = async () => {
    await tab.find({ css: "[role=status]" }, { timeout: 4000 });
    return normalize(await (await tab.find({ css: "body" })).text());
  };
  const observed = await read();
  await tab.reload();
  const reloaded = await read();
  if (c.reads < 2 || observed !== reloaded)
    throw Error("The receipt could not be verified after reload.");
  const picture = resolve(root, id + ".png");
  writeFileSync(picture, await tab.screenshot());
  release();
  return {
    plan,
    before,
    observed,
    reloaded,
    picture,
    ledger: c.events[0],
    receipt: c.receipt,
  };
}

// The verdict is frozen before scoring. A fresh page is used to reproduce each reported issue.
async function explore() {
  const ask = codexSession(root);
  practice = await startPractice();
  const bro = await browser.start({ headless: true });
  try {
    const tab = await bro.page();
    const scores = [];
    for (const journey of Object.keys(missions)) {
      const first = Boolean(randomInt(2));
      for (const bug of [first, !first]) {
        const id = "case-" + (scores.length + 1);
        console.log(id, journey, "· checking local page");
        const a = await attempt(tab, ask, journey, bug, id);
        const finding = ask(
          "Judge the receipt against the original mission and initial UI. Check arithmetic, dates and formatting where relevant. Give a concise plain-English explanation grounded in actual displayed values. " +
            JSON.stringify({
              task: missions[journey],
              before: a.before,
              plan: a.plan,
              observed: a.observed,
              reloaded: a.reloaded,
            }),
          { defect: { type: "boolean" }, evidence: text },
        );
        if (typeof finding.defect !== "boolean" || !finding.evidence)
          throw Error("Missing verdict");
        writeFileSync(
          resolve(root, id + ".json"),
          JSON.stringify(
            {
              plan: a.plan,
              before: a.before,
              observed: a.observed,
              reloaded: a.reloaded,
              finding,
            },
            null,
            2,
          ),
        );
        const again = finding.defect
          ? await attempt(tab, ask, journey, bug, id + "-repeat", a.plan)
          : null;
        const reproduced = !!again && again.observed === a.observed;
        const score = bug
          ? finding.defect
            ? "detected"
            : "missed"
          : finding.defect
            ? "false alarm"
            : "clean";
        const row =
          journey === "transfer"
            ? {
                id,
                variant: bug ? "planted" : "clean",
                ledger: a.ledger,
                finding,
                score,
                reproduced,
              }
            : {
                mode: "Codex",
                round: 1,
                case: scores.length + 1,
                journey,
                bug,
                score,
                receipt: a.receipt,
                finding,
                reproduced,
              };
        scores.push(row);
        writeFileSync(
          resolve(root, "score.json"),
          JSON.stringify(scores, null, 2),
        );
        const entry = simulation(row, a.picture);
        entry.detail = finding.evidence;
        publish(entry);
        if (reproduced && score === "detected") {
          // Keep the finding even when a candidate cannot be validated.
          try {
            entry.regression = verify(generate(row, a.plan), root);
            if (!entry.regression.verified)
              throw Error(
                "The faulty and clean checks did not match the expected outcomes.",
              );
            console.log(journey, "· regression verified against both variants");
          } catch (error) {
            publish({
              kind: "issue",
              name: journey + " regression verification",
              actual: error.message,
            });
            process.exitCode = 1;
          }
          publish({
            ...entry,
            source: id + " · independent browser replay",
            picture: again.picture,
            detail: again.observed,
          });
        }
        if (
          score === "missed" ||
          score === "false alarm" ||
          (finding.defect && !reproduced)
        )
          process.exitCode = 1;
        console.log(
          id,
          score,
          reproduced ? "· reproduced on a fresh page" : "",
        );
      }
    }
  } finally {
    await bro.stop();
  }
}
try {
  await explore();
} catch (e) {
  publish({
    kind: "issue",
    name: "Exploration interrupted",
    actual: e.message,
  });
  console.error(e.message);
  process.exitCode = 1;
} finally {
  practice?.close();
}

import { expectedReceipt, receiptResult } from "../framework/bank/receipt.mjs";
import { observeCase } from "../framework/bank/observe.mjs";
import { controls } from "../framework/bank/controls.mjs";
import { randomInt } from "node:crypto";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
import { browser } from "vibium";
import { startPractice } from "../framework/practice-server.mjs";
import { automatic } from "../framework/reporting/report.mjs";
import { simulation } from "../framework/reporting/simulation.mjs";
import { codexSession } from "../framework/explorer.mjs";
import { generate, verify } from "../framework/regressions.mjs";

import {
  explorationScope,
  prepareMission,
} from "../framework/exploration-mission.mjs";
const requested = process.argv[2] === "--mission";
let mission;
const root = resolve("reports", "explore-" + Date.now());
if (requested) console.log("Mission report:", root);
const usage = [];
const publish = automatic(
  requested ? "Codex mission exploration" : "Codex exploration",
  "Local simulations · Vibium",
  root,
);
const text = { type: "string" };
const forms = Object.fromEntries(
  Object.values(controls).map((c) => [c.fixture, c]),
);
let practice;
function attempt(tab, ask, journey, bug, id, replay) {
  return observeCase({
    practice,
    root,
    tab,
    ask,
    control: forms[journey],
    bug,
    id,
    replay,
    act: mission?.attempt(id) ?? (() => {}),
    capture: Boolean(mission),
  });
}
// The verdict is frozen before scoring. A fresh page is used to reproduce each reported issue.
async function explore() {
  const scope = requested
    ? explorationScope(process.argv.slice(3).join(" "))
    : null;
  const session = codexSession(root, (turn) => {
    if (!requested) return;
    usage.push({
      input: turn?.input_tokens ?? null,
      cached: turn?.cached_input_tokens ?? null,
      output: turn?.output_tokens ?? null,
    });
    writeFileSync(resolve(root, "usage.json"), JSON.stringify(usage, null, 2));
  });
  if (scope) mission = prepareMission(scope, session, root);
  const ask = mission?.decide ?? session;
  practice = await startPractice();
  const bro = await browser.start({ headless: true });
  try {
    const tab = await bro.page();
    const scores = [];
    const queue = Object.keys(forms);
    for (
      let index = 0;
      index < (scope?.journeys.length ?? queue.length);
      index++
    ) {
      const journey = mission
        ? controls[mission.current].fixture
        : queue[index];
      let sharedPlan, next;
      const first = Boolean(randomInt(2));
      for (const bug of [first, !first]) {
        const id = "case-" + (scores.length + 1);
        console.log(id, journey, "· checking local page");
        const a = await attempt(tab, ask, journey, bug, id, sharedPlan);
        if (mission) sharedPlan = a.plan;
        const choices = mission && bug !== first ? mission.remaining : [];
        const finding = ask(
          (choices.length
            ? "Choose the next relevant workflow from " +
              choices.join(", ") +
              " and return it in next. "
            : "") +
            "Judge the receipt against the original mission and initial UI. Check arithmetic, dates and formatting where relevant. Give a concise plain-English explanation grounded in actual displayed values. " +
            JSON.stringify({
              task: forms[journey].task,
              expected: mission?.expected,
              focus: scope?.focus,
              before: a.before,
              plan: a.plan,
              observed: a.observed,
              reloaded: a.reloaded,
            }),
          {
            defect: { type: "boolean" },
            evidence: text,
            ...(choices.length
              ? { next: { type: "string", enum: choices } }
              : {}),
          },
        );
        if (choices.length) next = finding.next;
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
        const expected = mission
          ? expectedReceipt(mission.current, mission.expected)
          : null;
        const mismatch = mission
          ? receiptResult(expected, a).mismatch
          : finding.defect;
        const again =
          finding.defect || mismatch
            ? await attempt(tab, ask, journey, bug, id + "-repeat", a.plan)
            : null;
        const reproduced = mission
          ? receiptResult(expected, a, again).reproduced
          : !!again && again.observed === a.observed;
        const unexpected =
          mission && (mismatch !== bug || a.observed !== a.reloaded);
        const score = unexpected
          ? "inconclusive"
          : bug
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
        const entry = unexpected
          ? {
              kind: mismatch ? "suspected" : "issue",
              seeded: bug,
              score,
              name: journey + " receipt differs from the fixture contract",
              expected,
              actual:
                "After submit: " +
                a.observed +
                " / After reload: " +
                a.reloaded,
              impact:
                "Review the visible receipt and the fixture before classifying this result.",
              steps: [
                forms[journey].task,
                "Compare the submitted and reloaded receipts.",
              ],
              source: "Codex · case " + id,
              picture: a.picture,
            }
          : simulation(row, a.picture);
        if (mission) entry.capture = id;
        entry.detail = finding.evidence;
        publish(entry);
        if (unexpected && reproduced)
          publish({
            ...entry,
            capture: id + "-repeat",
            picture: again.picture,
            source: id + " · independent browser replay",
          });
        if (reproduced && score === "detected") {
          // Keep the finding even when a candidate cannot be validated.
          try {
            mission?.reserveChecks();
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
            capture: mission ? id + "-repeat" : undefined,
            detail: again.observed,
          });
        }
        if (
          unexpected ||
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
      if (mission) {
        if (!mission.remaining.length) break;
        mission.next(next);
      }
    }
  } finally {
    await bro.stop();
  }
}
try {
  await explore();
  mission?.finish(process.exitCode ? "Needs review" : "Completed");
} catch (e) {
  mission?.finish("Interrupted");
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

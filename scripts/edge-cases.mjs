import { browser } from "vibium";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { begin, record, finish } from "../framework/reporting/report.mjs";
import { startPractice } from "../framework/practice-server.mjs";
import { controls } from "../framework/bank/controls.mjs";
import {
  branch,
  evaluateInput,
  probes,
} from "../framework/bank/edge-cases.mjs";
import { setTimeout as wait } from "node:timers/promises";

const dir = begin("Adaptive input checks", "Local simulations · Vibium");
let practice,
  bro,
  tab,
  index = 0;
async function trial(input, replay = false) {
  const control = controls[input.journey];
  const page = practice.open(control.fixture, false);
  const capture = "case-" + index + (replay ? "-repeat" : "");
  const read = async () =>
    tab.evaluate(() =>
      Array.from(document.querySelectorAll("p"), (p) => p.innerText)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    );
  try {
    await tab.go(page.url);
    await (
      await tab.find(
        { role: "textbox", name: control.field },
        { timeout: 3000 },
      )
    ).fill(input.value);
    await tab.evaluate(
      () => (document.documentElement.dataset.pending = "true"),
    );
    writeFileSync(join(dir, capture + "-before.png"), await tab.screenshot());
    await (
      await tab.find(
        { role: "button", name: control.button },
        { timeout: 3000 },
      )
    ).click();
    let response;
    for (let n = 0; n < 60; n++) {
      try {
        response = await tab.evaluate(() =>
          document.documentElement.dataset.pending
            ? null
            : {
                status:
                  performance.getEntriesByType("navigation")[0]?.responseStatus,
                editable: !!document.querySelector(
                  "form input:not(:disabled):not([readonly])",
                ),
                feedback: document.body.innerText.trim().slice(0, 180),
                saved: !!document.querySelector("[role=status]"),
              },
        );
      } catch {}
      if (response) break;
      await wait(50);
    }
    if (!response) throw Error("No form response within the navigation limit.");
    writeFileSync(join(dir, capture + "-receipt.png"), await tab.screenshot());
    if (response.status === 200 && response.saved) {
      response.receipt = await read();
      await tab.reload();
      await tab.find({ css: "[role=status]" }, { timeout: 3000 });
      response.reload = await read();
    }
    const entry = evaluateInput(input, response);
    const source =
      "Scripted " +
      input.journey +
      " · " +
      capture +
      (replay ? " · independent browser replay" : "");
    record(dir, {
      ...entry,
      source,
      capture,
      detail: input.after
        ? "Follow-up to " + JSON.stringify(input.after)
        : "Initial probe",
    });
    return { accepted: response.status === 200, entry };
  } finally {
    page.release();
  }
}
async function check(input) {
  index++;
  const result = await trial(input);
  console.log(index, input.value, result.entry.name);
  if (result.entry.kind === "suspected") {
    process.exitCode = 1;
    const repeat = await trial(input, true);
    if (result.entry.actual !== repeat.entry.actual)
      record(dir, {
        kind: "issue",
        name: "Replay changed for " + input.value,
        source: "Scripted replay",
        actual: repeat.entry.actual,
      });
  }
  return result.accepted;
}
try {
  practice = await startPractice();
  bro = await browser.start({ headless: true });
  tab = await bro.page();
  for (const probe of probes) {
    const [journey, value, valid] = probe;
    const accepted = await check({ journey, value, valid });
    await check(branch(probe, accepted));
  }
} catch (error) {
  process.exitCode = 2;
  record(dir, {
    kind: "issue",
    name: "Input checks interrupted",
    source: "Scripted local browser",
    actual: error.message,
  });
  console.error(error.message);
} finally {
  practice?.close();
  try {
    await bro?.stop();
  } finally {
    finish(dir, process.exitCode ?? 0);
  }
}

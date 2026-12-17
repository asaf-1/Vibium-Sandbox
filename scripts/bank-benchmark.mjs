import { browser } from "vibium";
import { begin, record, finish } from "../framework/reporting/report.mjs";
import { environment } from "../framework/bank/live-coverage.mjs";
import { loginPage, readiness } from "../framework/bank/connection.mjs";
import { median } from "../framework/bank/analytics.mjs";

if (process.argv.length !== 2)
  throw Error("Live benchmark accepts no options.");
const dir = begin("Sandbox Bank readiness benchmark", environment);
const samples = [];
try {
  for (let i = 1; i <= 3; i++) {
    const start = performance.now();
    let bro,
      stage = "starting Chrome",
      elapsed;
    const entry = {
      name: "Fresh browser " + i,
      source: "Vibium live benchmark",
      expected:
        "Open the signed-out login page and observe HTTP 200 with ready status.",
    };
    try {
      try {
        bro = await browser.start({ headless: true });
        const page = await bro.page();
        await page.setViewport({ width: 1280, height: 900 });
        stage = "waiting for the signed-out login page";
        await loginPage(page);
        stage = "checking bank readiness";
        if (!(await readiness(page))) throw Error();
        elapsed = Math.round(performance.now() - start);
        stage = "closing Chrome";
      } finally {
        await bro?.stop();
      }
    } catch {
      record(dir, {
        ...entry,
        kind: "issue",
        actual:
          "Blocked while " +
          stage +
          ". Stopped without counting this attempt as a successful sample.",
      });
      process.exitCode = 2;
      break;
    }
    samples.push(elapsed);
    const actual =
      "Login and readiness passed in " +
      elapsed +
      " ms." +
      (i === 3 ? " Median of three: " + median(samples) + " ms." : "");
    record(dir, {
      ...entry,
      kind: "clean",
      actual,
      detail: "elapsedMs=" + elapsed,
    });
    console.log(actual);
  }
} finally {
  finish(dir, process.exitCode ?? 0);
}

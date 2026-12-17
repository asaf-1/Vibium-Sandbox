import { browser } from "vibium";
import { join } from "node:path";
import { writeFileSync, unlinkSync } from "node:fs";
import { begin, record, finish } from "../framework/reporting/report.mjs";
import { bankOrigin } from "../framework/bank/connection.mjs";
import { steps, sessionChecks } from "../framework/bank/session.mjs";

const dir = begin(
  "Sandbox Bank customer session",
  "Deployed Sandbox Bank · " + new URL(bankOrigin).host,
);
const source = "Vibium · deployed customer session";
const observations = [
  "The signup form opened the profile for the new synthetic email.",
  "The profile still displayed the same email after reload.",
  "Reopening the profile displayed a sign-in prompt without the test email.",
  "The login form returned the browser to the matching profile.",
  "After logout and reload, the sign-in prompt was visible and the test email was absent.",
];
let bro,
  completed = 0;
try {
  if (process.argv.length !== 2) throw Error();
  bro = await browser.start({ headless: true });
  const page = await bro.page();
  await page.setViewport({ width: 1280, height: 900 });
  await sessionChecks(page, async (index) => {
    const [name, expected] = steps[index];
    let picture;
    if (index === 4) {
      picture = join(dir, "case-5.png");
      writeFileSync(picture, await page.screenshot());
    }
    record(dir, {
      name,
      expected,
      source,
      kind: "clean",
      actual: observations[index],
      picture,
    });
    if (picture) unlinkSync(picture);
    console.log("Passed", name);
    completed++;
  });
} catch {
  process.exitCode = 2;
  const [name, expected] = steps[completed] ?? [
    "Session cleanup",
    "Close the test browser.",
  ];
  record(dir, {
    kind: "issue",
    source,
    name,
    expected,
    actual:
      "Could not confirm this step. The run stopped without retrying registration. A disposable customer may remain in the sandbox.",
  });
  console.error("Unable to confirm:", name);
} finally {
  try {
    await bro?.stop();
  } finally {
    finish(dir, process.exitCode ?? 0);
  }
}

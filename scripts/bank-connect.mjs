import { browser } from "vibium";
import { writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { begin, record, finish } from "../framework/reporting/report.mjs";
import {
  bankOrigin,
  loginPage,
  readiness,
} from "../framework/bank/connection.mjs";

const dir = begin(
  "Sandbox Bank connection",
  "Deployed Sandbox Bank · " + new URL(bankOrigin).host,
);
let bro;
let check = "Open the signed-out Sandbox Bank page";
let expected =
  "HTTP 200, Sandbox Bank title, email and password fields, Log in button and registration link.";
const source = "Read-only Vibium browser";
try {
  if (process.argv.length !== 2)
    throw Error("This check accepts no arguments.");
  bro = await browser.start({ headless: true });
  const page = await bro.page();
  await page.setViewport({ width: 1280, height: 900 });
  await loginPage(page);
  const picture = join(dir, "case-1.png");
  writeFileSync(picture, await page.screenshot());
  record(dir, {
    kind: "clean",
    name: check,
    expected,
    actual: "Sandbox Bank opened with all four signed-out controls visible.",
    picture,
    source,
  });
  unlinkSync(picture);
  check = "Check the bank service readiness";
  expected = "The readiness endpoint returns HTTP 200 and reports ready.";
  if (!(await readiness(page)))
    throw Error("Bank readiness could not be confirmed.");
  record(dir, {
    kind: "clean",
    name: check,
    expected,
    actual: "HTTP 200 and ready. No account or transaction was submitted.",
    source,
  });
} catch (error) {
  process.exitCode = 2;
  const reason = /^(Login page |Bank readiness |This check )/.test(
    error.message,
  )
    ? error.message
    : "Browser or network unavailable. Check Chrome and connectivity before retrying.";
  record(dir, { kind: "issue", name: check, source, expected, actual: reason });
  console.error(reason);
} finally {
  try {
    await bro?.stop();
  } finally {
    finish(dir, process.exitCode ?? 0);
  }
}

import { browser } from "vibium";
import { begin, record, finish } from "../framework/reporting/report.mjs";
import { environment } from "../framework/bank/live-coverage.mjs";
import { steps, sessionChecks } from "../framework/bank/session.mjs";
import {
  observe,
  networkResult,
  regression,
} from "../framework/bank/regression.mjs";
const checks = [
  ...steps.slice(0, 4),
  [
    "USD overview total",
    "Checking plus Savings equals the total formatted as US dollars.",
  ],
  [
    "Own account choices",
    "Only Savings is available from Checking among these two accounts.",
  ],
  ["Empty transfer", "A blank amount produces a field error before review."],
  [
    "Insufficient funds",
    "An amount $1 above Checking is refused and the error explains the balance.",
  ],
  ["Back from review", "Review and Back preserve $1.25 without confirming."],
  [
    "Scheduled date minimum",
    "The actual date control marks a day before its minimum invalid.",
  ],
  ["No funds moved", "Reloading shows unchanged balances after validation."],
  steps[4],
  [
    "Observe bank responses",
    "Registration returns 201 and login, logout, accounts and scheduled payments return 200.",
  ],
];
const dir = begin("Sandbox Bank regression", environment);
let bro,
  index = 0;
function check(ok, actual, blocked = false) {
  const [name, expected] = checks[index++];
  const kind = ok ? "clean" : blocked ? "issue" : "suspected";
  record(dir, {
    name,
    source: "Vibium live regression",
    expected,
    actual,
    kind,
    key: "bank-regression-" + name,
    steps: [
      "Register a disposable customer and sign back in.",
      name + ": " + expected,
      "Check the visible result and reload the overview.",
    ],
    impact:
      "A customer may receive incorrect information while preparing a payment.",
  });
  if (!ok) process.exitCode = blocked ? 2 : 1;
  console.log(kind, name);
}
try {
  if (process.argv.length !== 2) throw Error();
  bro = await browser.start({ headless: true });
  const page = await bro.page();
  await page.setViewport({ width: 1280, height: 900 });
  const seen = observe(page);
  await sessionChecks(
    page,
    (i) => check(true, steps[i][1]),
    (p) => regression(p, check),
  );
  const result = networkResult(seen);
  check(result.ok, result.actual, true);
} catch {
  if (index < checks.length)
    check(
      false,
      "Unable to verify this step. Stopped without retrying. A test customer and payee may remain.",
      true,
    );
  process.exitCode = 2;
} finally {
  try {
    await bro?.stop();
  } finally {
    finish(dir, process.exitCode ?? 0);
  }
}

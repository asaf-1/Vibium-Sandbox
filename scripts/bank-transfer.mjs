import { browser } from "vibium";
import { begin, record, finish } from "../framework/reporting/report.mjs";
import { bankOrigin } from "../framework/bank/connection.mjs";
import { sessionChecks, steps } from "../framework/bank/session.mjs";
import { transfer } from "../framework/bank/transfer.mjs";

const checks = [
  ...steps.slice(0, 4),
  [
    "Review transfer",
    "The form shows $1 from the new customer's Checking to Savings.",
  ],
  ["Read receipt", "The receipt shows $1 and a transaction reference."],
  [
    "Reconcile balances",
    "Checking falls $1, Savings rises $1 and the total stays unchanged before and after reload.",
  ],
  [
    "Check history",
    "One $1 Checking debit and one $1 Savings credit share the transfer memo after reload.",
  ],
  steps[4],
];
const dir = begin(
  "Sandbox Bank own-account transfer",
  "Deployed Sandbox Bank · " + new URL(bankOrigin).host,
);
const source = "Vibium · deployed own-account transfer";
let bro,
  completed = 0;
function report(index, ok, actual) {
  const [name, expected] = checks[index];
  record(dir, {
    source,
    name,
    expected,
    actual,
    kind: ok ? "clean" : "suspected",
    key: "own-transfer-" + index,
    steps: [
      "Register a fresh practice customer and sign back in.",
      "Review and confirm one $1 Checking to Savings transfer.",
      "Compare the receipt, balances and history after reload.",
    ],
    impact: "The customer may see conflicting records of the same transfer.",
  });
  if (!ok) process.exitCode = 1;
  completed++;
  console.log(ok ? "Passed" : "Mismatch", name);
}
try {
  if (process.argv.length !== 2) throw Error();
  bro = await browser.start({ headless: true });
  const page = await bro.page();
  await page.setViewport({ width: 1280, height: 900 });
  await sessionChecks(
    page,
    (i) => report(i === 4 ? 8 : i, true, steps[i][1]),
    (p) => transfer(p, (i, ok, actual) => report(i + 4, ok, actual)),
  );
} catch {
  process.exitCode = 2;
  const [name, expected] = checks[completed] ?? [
    "Cleanup",
    "Close the browser.",
  ];
  record(dir, {
    source,
    name,
    expected,
    kind: "issue",
    actual:
      "Could not verify this step. " +
      (completed < 5
        ? "No transfer confirmation was attempted."
        : "A transfer may have posted. Check the saved evidence before another run.") +
      " No automatic retry. A disposable account may remain.",
  });
  console.error("Unable to confirm", name);
} finally {
  try {
    await bro?.stop();
  } finally {
    finish(dir, process.exitCode ?? 0);
  }
}

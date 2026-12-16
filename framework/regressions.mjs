import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

// Independent business expectations. Never compile an agent response or a receipt as code.
const rules = {
  transfer: {
    title: "A fee-free transfer preserves the combined balance",
    field: "Amount in USD",
    value: "25.00",
    button: "Transfer",
    expected:
      "Checking $475.00 Savings $125.00 Checking to Savings · USD · No fees Transfer complete. $25.00 transferred.",
  },
  bill: {
    title: "A scheduled payment keeps the requested date",
    field: "Due date YYYY-MM-DD",
    value: "2027-01-15",
    button: "Schedule payment",
    expected: "City Power · Checking · $40.00 once · 2027-01-15",
  },
  currency: {
    title: "German currency uses the correct separators",
    field: "",
    value: "",
    button: "Apply German format",
    expected: "1.234,56 €",
  },
};
export function generate(row, plan) {
  if (
    row.score !== "detected" ||
    row.reproduced !== true ||
    row.finding?.defect !== true
  )
    return null;
  const journey = row.journey ?? "transfer";
  if (!Object.hasOwn(rules, journey)) throw Error("Unsupported journey");
  const rule = rules[journey];
  const amount =
    journey === "transfer" && plan.value === "25" ? "25.00" : plan.value;
  if (
    plan.field !== rule.field ||
    plan.button !== rule.button ||
    amount !== rule.value
  )
    throw Error("Unrecognized action plan");
  const observed =
    journey === "transfer"
      ? transferText(row.ledger)
      : row.receipt.replace(/\s+/g, " ").trim();
  if (observed === rule.expected)
    throw Error("No receipt difference to reproduce");
  const lines = [
    "// Generated for review. Only the fixture chooses the variant.",
    'import assert from "node:assert/strict";',
    'import { test } from "node:test";',
    'import { readReceipt, withPractice } from "../../framework/regression.js";',
    "",
    "test(" + JSON.stringify(rule.title) + ", async () => {",
    '  await withPractice("' + journey + '", async (page) => {',
  ];
  if (rule.field)
    lines.push(
      '    const input = await page.find({ role: "textbox", name: ' +
        JSON.stringify(rule.field) +
        " });",
      "    await input.fill(" + JSON.stringify(rule.value) + ");",
    );
  lines.push(
    '    const submit = await page.find({ role: "button", name: ' +
      JSON.stringify(rule.button) +
      " });",
    "    await submit.click();",
    "",
    "    // Check both the initial receipt and the persisted result.",
    "    const initial = await readReceipt(page);",
    "    await page.reload();",
    "    const reloaded = await readReceipt(page);",
    "    const expected = " + JSON.stringify(rule.expected) + ";",
    "    assert.deepEqual([initial, reloaded], [expected, expected]);",
    "  });",
    "});",
    "",
  );
  return {
    journey,
    title: rule.title,
    source: lines.join("\n"),
    expected: rule.expected,
    observed,
  };
}
function transferText(ledger) {
  if (ledger.amount !== 2500) throw Error("Unexpected transfer amount");
  const dollars = (cents) => "$" + (cents / 100).toFixed(2);
  return (
    "Checking " +
    dollars(ledger.checking) +
    " Savings " +
    dollars(ledger.savings) +
    " Checking to Savings · USD · No fees Transfer complete. $25.00 transferred."
  );
}

// Refuse to replace or execute an edited test. Reuse unchanged candidates across runs.
export function saveCandidate(dir, candidate) {
  mkdirSync(dir, { recursive: true });
  const path = resolve(dir, candidate.journey + ".spec.ts");
  if (!existsSync(path)) writeFileSync(path, candidate.source, { flag: "wx" });
  if (readFileSync(path, "utf8").replaceAll("\r\n", "\n") !== candidate.source)
    throw Error(
      "Review existing edits in " +
        candidate.journey +
        ".spec.ts before regenerating.",
    );
  return path;
}

export function matches(candidate, variant, status, events) {
  const [event] = events;
  if (events.length !== 1 || event.skipped || event.name !== candidate.title)
    return false;
  if (variant === "clean") return status === 0 && event.type === "test:pass";
  return (
    variant === "faulty" &&
    status === 1 &&
    event.type === "test:fail" &&
    event.code === "ERR_ASSERTION" &&
    isDeepStrictEqual(event.expected, [
      candidate.expected,
      candidate.expected,
    ]) &&
    isDeepStrictEqual(event.actual, [candidate.observed, candidate.observed])
  );
}
export function verify(candidate, root) {
  const path = saveCandidate(resolve("tests/candidates"), candidate);
  const attempts = ["faulty", "clean"].map((variant) => {
    const child = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--test",
        "--test-reporter=./framework/reporting/regression-events.mjs",
        path,
      ],
      {
        env: {
          ...process.env,
          VIBIUM_VARIANT: variant,
          NODE_TEST_CONTEXT: undefined,
        },
        encoding: "utf8",
        timeout: 45000,
        windowsHide: true,
      },
    );
    const events = child.stdout
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    return {
      variant,
      status: child.status,
      verified: matches(candidate, variant, child.status, events),
      events,
    };
  });
  const folder = resolve(root, "regressions");
  mkdirSync(folder, { recursive: true });
  const file = candidate.journey + ".json";
  writeFileSync(
    resolve(folder, file),
    JSON.stringify({ title: candidate.title, attempts }, null, 2),
  );
  writeFileSync(
    resolve(folder, candidate.journey + ".ts.txt"),
    candidate.source,
  );
  return {
    journey: candidate.journey,
    verified: attempts.every((a) => a.verified),
  };
}

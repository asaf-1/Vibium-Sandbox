import { randomBytes } from "node:crypto";
import { bankOrigin } from "./connection.mjs";
import { requireRoute } from "./session.mjs";

export function cents(value) {
  if (!/^\$(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(value))
    throw Error("Unrecognized USD amount");
  const n = Number(value.replace(/[$,.]/g, ""));
  if (!Number.isSafeInteger(n)) throw Error("Unsafe amount");
  return n;
}
export function snapshot(cards, total) {
  const pick = (name) => {
    const matches = cards.filter((c) => c.name.includes(name));
    if (matches.length !== 1 || !matches[0].id)
      throw Error("Ambiguous accounts");
    return matches[0];
  };
  const from = pick("Checking"),
    to = pick("Savings");
  if (from.id === to.id) throw Error("Identical accounts");
  return {
    from: from.id,
    to: to.id,
    checking: cents(from.balance),
    savings: cents(to.balance),
    total: cents(total),
  };
}
export function reconciled(a, b) {
  if (a.from !== b.from || a.to !== b.to) throw Error("Accounts changed");
  return (
    a.checking - b.checking === 100 &&
    b.savings - a.savings === 100 &&
    a.total === b.total
  );
}
const dollars = (n) => "$" + (n / 100).toFixed(2);
const describe = (a) =>
  "Checking " +
  dollars(a.checking) +
  ", Savings " +
  dollars(a.savings) +
  ", total " +
  dollars(a.total);
export async function transfer(page, report) {
  const form = "bank/transfer";
  const guard = async (route) => requireRoute(await page.url(), route);
  const go = async (route) => {
    await page.go(bankOrigin + "/app/" + route);
    await guard(route);
  };
  const find = (css) => page.find({ css }, { timeout: 12000 });
  const field = async (id) => {
    const el = await find('[data-testid="' + id + '"]');
    await guard(form);
    return el;
  };
  await go("bank");
  const before = await readBalances(page);
  if (before.checking < 100) throw Error("Insufficient funds");
  const memo = "Vibium QA " + randomBytes(6).toString("hex");
  await go(form);
  await (await field("transfer-from")).selectOption(before.from);
  await (await field("transfer-to-own")).click();
  await (await field("transfer-to-account")).selectOption(before.to);
  await (await field("transfer-amount")).fill("1.00");
  await (await field("transfer-memo")).fill(memo);
  const selected = await page.evaluate(() =>
    ["from", "to-account", "amount", "memo"].map(
      (id) =>
        document.querySelector('[data-testid="transfer-' + id + '"]').value,
    ),
  );
  if (
    JSON.stringify(selected) !==
    JSON.stringify([before.from, before.to, "1.00", memo])
  )
    throw Error("Selection changed");
  await (await field("transfer-review")).click();
  const amount = cents((await (await field("summary-amount")).text()).trim());
  const summary = await page.evaluate(() => document.body.innerText);
  if (!validReview(amount, summary, memo)) throw Error("Review unclear");
  report(0, true, describe(before) + ". Reviewed $1 from Checking to Savings.");
  await (await field("transfer-confirm")).click();
  const moved = cents((await (await field("receipt-amount")).text()).trim());
  const reference = (await (await field("receipt-id")).text()).trim();
  if (!reference) throw Error("Missing reference");
  report(
    1,
    moved === 100,
    "The receipt has a reference and shows " + dollars(moved) + ".",
  );
  await go("bank");
  const after = await readBalances(page);
  await page.reload();
  const saved = await readBalances(page);
  report(
    2,
    reconciled(before, after) && reconciled(before, saved),
    "Before: " +
      describe(before) +
      ". After: " +
      describe(after) +
      ". Reloaded: " +
      describe(saved) +
      ".",
  );
  await guard("bank");
  await checkHistory(page, memo, report);
}

export function journalMatches(rows) {
  return (
    rows.length === 2 &&
    rows.some(
      (row) =>
        /\bChecking\b/.test(row) &&
        row.includes("(Transfer out)") &&
        /-\$1\.00$/.test(row.trim()),
    ) &&
    rows.some(
      (row) =>
        /\bSavings\b/.test(row) &&
        row.includes("(Transfer in)") &&
        /\+\$1\.00$/.test(row.trim()),
    )
  );
}

export async function checkHistory(page, memo, report) {
  await page.find(
    { css: '[data-testid^="activity-row-"],tr' },
    { timeout: 12000 },
  );
  requireRoute(await page.url(), "bank");
  const rows = await page.evaluate(
    "(" +
      function (memo) {
        return Array.from(
          document.querySelectorAll('[data-testid^="activity-row-"],tr'),
        )
          .filter((el) => el.checkVisibility() && el.innerText.includes(memo))
          .filter(
            (el, i, rows) =>
              !rows.some((other) => other !== el && el.contains(other)),
          )
          .map((el) => el.innerText);
      }.toString() +
      ")(" +
      JSON.stringify(memo) +
      ")",
  );
  if (!rows.length) throw Error("History unavailable");
  const ok = journalMatches(rows);
  report(
    3,
    ok,
    ok
      ? "The same memo appears on exactly two entries after reload. Checking shows -$1.00 and Savings shows +$1.00."
      : "Found " +
          rows.length +
          " matching entries. Expected one $1 Checking debit and one $1 Savings credit.",
  );
}

export function validReview(amount, summary, memo) {
  const lines = summary
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const text = lines.join("\n");
  return (
    amount === 100 &&
    text.includes(memo) &&
    /^From:?\s+Checking\b/im.test(text) &&
    /^To:?\s+Savings\b/im.test(text) &&
    !/\b(recipient|external|scheduled|recurring)\b/i.test(text) &&
    !/\bfees?\b/i.test(text.replace(/^fees?:?\s+\$0\.00$/gim, ""))
  );
}

export async function readBalances(page) {
  const find = (css) => page.find({ css }, { timeout: 12000 });
  await find('[data-testid^="bank-account-card-"]');
  requireRoute(await page.url(), "bank");
  const data = await page.evaluate(() => {
    const read = (id) =>
      document
        .querySelector('[data-testid="' + CSS.escape(id) + '"]')
        ?.innerText.trim();
    const cards = Array.from(
      document.querySelectorAll('[data-testid^="bank-account-card-"]'),
      (el) => {
        const id = el.dataset.testid.slice("bank-account-card-".length);
        return {
          id,
          name: read("account-name-" + id),
          balance: read("account-balance-" + id),
        };
      },
    );
    return { cards, total: read("bank-total") };
  });
  return snapshot(data.cards, data.total);
}

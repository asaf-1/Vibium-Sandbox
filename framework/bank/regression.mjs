import { bankOrigin } from "./connection.mjs";
import { requireRoute } from "./session.mjs";
import { readBalances, cents } from "./transfer.mjs";
import { setTimeout as wait } from "node:timers/promises";

export const expectedCodes = {
  register: 201,
  login: 200,
  logout: 200,
  accounts: 200,
  "scheduled-payments": 200,
};
export function observe(page) {
  const seen = new Map();
  page.onResponse((response) => {
    const url = new URL(response.url());
    const key = url.pathname.slice("/api/bank/".length);
    if (
      url.origin !== bankOrigin ||
      url.pathname !== "/api/bank/" + key ||
      !Object.hasOwn(expectedCodes, key)
    )
      return;
    const code = response.status();
    if (Number.isInteger(code) && code >= 100 && code <= 599)
      seen.set(key, code);
  });
  return seen;
}
export function networkResult(seen) {
  const keys = Object.keys(expectedCodes);
  return {
    ok: keys.every((k) => seen.get(k) === expectedCodes[k]),
    actual: keys
      .map((k) => k + " " + (seen.get(k) ?? "not observed"))
      .join(", "),
  };
}
export async function regression(page, check) {
  let route;
  const go = async (name) => {
    route = name;
    await page.go(bankOrigin + "/app/" + route);
    requireRoute(await page.url(), route);
  };
  const field = async (id) => {
    const el = await page.find(
      { css: '[data-testid="' + id + '"]' },
      { timeout: 10000 },
    );
    requireRoute(await page.url(), route);
    return el;
  };
  await go("bank");
  const before = await readBalances(page);
  const displayed = (await (await field("bank-total")).text()).trim();
  const usd = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format((before.checking + before.savings) / 100);
  check(
    displayed === usd,
    "Expected " +
      usd +
      " from both balances. The overview showed " +
      displayed +
      ".",
  );
  const open = async () => {
    await go("bank/transfer");
    await (await field("transfer-from")).selectOption(before.from);
    await (await field("transfer-to-own")).click();
    return field("transfer-to-account");
  };
  const select = await open();
  const choices = await page.evaluate(() =>
    Array.from(
      document.querySelector('[data-testid="transfer-to-account"]').options,
      (o) => o.value,
    ),
  );
  const valid = choices.includes(before.to) && !choices.includes(before.from);
  check(
    valid,
    valid
      ? "Savings was available and Checking was excluded."
      : "The list included Checking or omitted Savings.",
  );
  if (!valid) throw Error();
  await select.selectOption(before.to);
  for (const amount of ["", ((before.checking + 100) / 100).toFixed(2)]) {
    if (amount) {
      await (await open()).selectOption(before.to);
      await (await field("transfer-amount")).fill(amount);
    }
    await (await field("transfer-review")).click();
    let state;
    for (let i = 0; i < 40; i++) {
      state = await page.evaluate(() => {
        const text = (id) =>
          document
            .querySelector('[data-testid="' + id + '"]')
            ?.innerText.trim();
        const error = text("transfer-amount-error");
        return {
          error: !!error,
          holds: /holds/i.test(error ?? ""),
          review: !!text("summary-amount"),
        };
      });
      if (state.error || state.review) break;
      await wait(150);
    }
    requireRoute(await page.url(), route);
    if (!state.error && !state.review) throw Error();
    check(
      state.error && !state.review && (!amount || state.holds),
      state.review
        ? "The invalid amount reached review. No transfer was confirmed."
        : amount && !state.holds
          ? "The message did not explain the available balance."
          : "An amount error appeared and the review screen stayed closed.",
    );
  }
  await (await open()).selectOption(before.to);
  await (await field("transfer-amount")).fill("1.25");
  await (await field("transfer-review")).click();
  const reviewed = cents((await (await field("summary-amount")).text()).trim());
  await (await field("transfer-back")).click();
  const kept = (await (await field("transfer-amount")).value()) === "1.25";
  check(
    reviewed === 125 && kept,
    reviewed === 125 && kept
      ? "Review showed $1.25 and Back retained 1.25."
      : "The review or restored amount differed from $1.25.",
  );
  await go("bank/bills");
  await (await field("payee-name")).fill("Vibium Utility");
  await (await field("payee-reference")).fill("QA123456");
  await (await field("payee-add")).click();
  await field("sched-payee");
  await field("sched-date");
  const date = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="sched-date"]');
    const min = el.min;
    if (!/^\d{4}-\d\d-\d\d$/.test(min)) return null;
    const past = new Date(Date.parse(min) - 86400000)
      .toISOString()
      .slice(0, 10);
    el.value = past;
    return {
      min,
      past,
      blocked:
        el.value === past && el.validity.rangeUnderflow && !el.validity.valid,
    };
  });
  if (!date) throw Error();
  check(
    date.blocked,
    date.past +
      " was " +
      (date.blocked ? "invalid" : "accepted") +
      " by the date control with minimum " +
      date.min +
      ". No payment submitted.",
  );
  await go("bank");
  await page.reload();
  const after = await readBalances(page);
  if (before.from !== after.from || before.to !== after.to) throw Error();
  const unchanged = ["checking", "savings", "total"].every(
    (k) => before[k] === after[k],
  );
  check(
    unchanged,
    unchanged
      ? "Checking, Savings and the total remained unchanged after reload."
      : "Balances changed without a payment or transfer confirmation.",
  );
}

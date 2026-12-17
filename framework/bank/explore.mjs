import { bankOrigin } from "./connection.mjs";
import { requireRoute } from "./session.mjs";
import { readBalances, cents } from "./transfer.mjs";
import { setTimeout as wait } from "node:timers/promises";

export const goals = {
  limits:
    "Explore transfer amount boundaries and rejection of invalid amounts.",
  drafts:
    "Explore precision and changes to unconfirmed drafts across Back and refresh.",
};
export function choose(ask, goal, available, history) {
  if (!Object.hasOwn(goals, goal) || !available.length)
    throw Error("Unknown goal");
  const options = ["reload", "back"];
  const decision = ask(
    goals[goal] +
      " Choose a new trial using the visible own-account amount input and Review button. Explore both valid and invalid cases where useful. For a review choose Back to inspect the retained amount or reload to interrupt the draft. Never confirm. Prior observations: " +
      JSON.stringify(history),
    {
      amount: { type: "string", enum: available },
      interrupt: { type: "string", enum: options },
    },
  );
  if (
    !available.includes(decision?.amount) ||
    !options.includes(decision.interrupt)
  )
    throw Error("Unsupported decision");
  return { amount: decision.amount, interrupt: decision.interrupt };
}
export function unchanged(before, after) {
  if (before.from !== after.from || before.to !== after.to)
    throw Error("Different accounts");
  return ["checking", "savings", "total"].every((k) => before[k] === after[k]);
}
export async function explore(page, ask, goal, report) {
  const form = "bank/transfer";
  async function open(p, route) {
    await p.go(bankOrigin + "/app/" + route);
    requireRoute(await p.url(), route);
  }
  async function field(id) {
    const el = await page.find(
      { css: '[data-testid="' + id + '"]' },
      { timeout: 12000 },
    );
    requireRoute(await page.url(), form);
    return el;
  }
  await open(page, "bank");
  const before = await readBalances(page);
  if (before.checking < 500) throw Error("Insufficient starting balance");
  const values = {
    "one-cent": 1,
    decimal: 123,
    "whole-dollar": 200,
    zero: 0,
    negative: -1,
    "over-balance": before.checking + 1,
    empty: null,
  };
  const history = [];
  const tab = await page.context.newPage();
  try {
    await open(tab, "bank");
    if (!unchanged(before, await readBalances(tab)))
      throw Error("Different starting balances");
    for (let i = 0; i < 3; i++) {
      await open(page, form);
      await (await field("transfer-from")).selectOption(before.from);
      await (await field("transfer-to-own")).click();
      await (await field("transfer-to-account")).selectOption(before.to);
      const input = await field("transfer-amount");
      await field("transfer-review");
      const available = Object.keys(values).filter(
        (k) => !history.some((h) => h.amount === k),
      );
      const decision = choose(ask, goal, available, history);
      const { amount, interrupt } = decision;
      const n = values[amount],
        valid = n > 0 && n <= before.checking;
      const value = n === null ? "" : (n / 100).toFixed(2);
      requireRoute(await page.url(), form);
      if (value) await input.fill(value);
      if ((await input.value()) !== value) throw Error("Input not retained");
      await (await field("transfer-review")).click();
      let state;
      for (let attempt = 0; attempt < 50; attempt++) {
        requireRoute(await page.url(), form);
        state = await page.evaluate(() => {
          const visible = (id) => {
            const el = document.querySelector('[data-testid="' + id + '"]');
            return el?.checkVisibility() ? el.innerText.trim() : "";
          };
          return {
            rejected: !!visible("transfer-amount-error"),
            review: visible("summary-amount"),
            receipt: !!visible("receipt-amount"),
          };
        });
        if (state.receipt || state.rejected || state.review) break;
        await wait(150);
      }
      if (!state.receipt && !state.rejected && !state.review)
        throw Error("Unclear form state");
      let ok =
        !state.receipt &&
        (valid
          ? !!state.review && !state.rejected && cents(state.review) === n
          : state.rejected && !state.review);
      let outcome = state.receipt
        ? "Unexpected receipt"
        : state.review
          ? "Review displayed $" + (cents(state.review) / 100).toFixed(2)
          : "Amount error displayed";
      if (!state.receipt && state.review && interrupt === "back") {
        await (await field("transfer-back")).click();
        const kept = (await (await field("transfer-amount")).value()) === value;
        ok = ok && kept;
        outcome += kept ? ". Back kept the input" : ". Back changed the input";
      } else if (!state.receipt) {
        await page.reload();
        requireRoute(await page.url(), form);
        await field("transfer-amount");
        outcome += ". Reload returned to the form";
      }
      await tab.reload();
      const same = unchanged(before, await readBalances(tab));
      outcome += same
        ? ". Second tab balances unchanged."
        : ". Second tab balances changed.";
      history.push({ amount, outcome });
      report(
        "Codex trial " + (i + 1) + " / " + amount,
        valid
          ? "Review the entered amount without moving funds."
          : "Reject the invalid amount without moving funds.",
        outcome,
        ok && same,
        [
          "Choose Checking to Savings.",
          "Enter " + (value || "a blank amount") + " and select Review.",
          "Check the draft and reload the other tab.",
        ],
      );
      if (!same || state.receipt) throw Error("Unexpected bank change");
    }
    await open(page, "bank");
    await page.reload();
    const same = unchanged(before, await readBalances(page));
    report(
      "Reconcile after interruption",
      "Both balances and total remain unchanged.",
      same
        ? "Reloaded overview matches the starting balances."
        : "Balances differ after reload.",
      same,
      history.map((h) => h.amount),
    );
  } finally {
    await tab.close();
  }
}

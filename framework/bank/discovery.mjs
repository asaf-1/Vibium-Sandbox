import { liveRun } from "./live-coverage.mjs";
import { setTimeout as wait } from "node:timers/promises";
import { bankOrigin } from "./connection.mjs";
import { requireRoute } from "./session.mjs";
import { cents, readBalances } from "./transfer.mjs";
import { unchanged } from "./explore.mjs";

// Only product-specific, reviewed controls can be operated. Never execute a model selector.
const rules = {
  transfer: {
    fields: [
      "transfer-from",
      "transfer-to-own",
      "transfer-to-account",
      "transfer-amount",
      "transfer-review",
    ],
    min: 1,
    max: 499,
    unit: "cents",
    expect: "Review shows the entered amount and Back keeps it.",
  },
  bills: {
    fields: ["payee-name", "payee-reference"],
    min: 1000,
    max: 999999,
    unit: "numeric reference suffix",
    expect: "The unsaved name and reference survive focus changes.",
  },
  loans: {
    fields: ["loan-amount", "quote-total", "quote-interest"],
    min: 1000,
    max: 9000,
    unit: "whole dollars",
    expect: "The displayed total equals principal plus displayed interest.",
  },
  requests: {
    fields: ["request-amount", "request-memo"],
    min: 1,
    max: 9999,
    unit: "cents",
    expect: "Editing the memo preserves the draft amount.",
  },
};
export function eligible(links, visited) {
  return Object.keys(rules).filter(
    (id) =>
      !visited.includes(id) && links.includes(bankOrigin + "/app/bank/" + id),
  );
}
export function nextPage(ask, options, history) {
  if (!options.length) throw Error("No eligible page");
  const { page } = ask(
    "Choose the next visible banking page for a draft-only QA trial. Seek a different risk from the prior results. Prior observations: " +
      JSON.stringify(history),
    { page: { type: "string", enum: options } },
  );
  if (!options.includes(page) || !Object.hasOwn(rules, page))
    throw Error("Invalid destination");
  return page;
}
// Only retain validated numbers. Never pass stored report text back into Codex.
export function priorInputs(runs) {
  const last = runs.find(
    (r) =>
      r.title === "Sandbox Bank discovery" && liveRun(r)?.passed && !r.verify,
  );
  const result = new Map();
  for (const c of last?.checks ?? []) {
    const id = c.name.match(/^Discover (transfer|bills|loans|requests)$/)?.[1];
    if (!id) continue;
    const marker = c.detail?.match(/Input number (\d+)\./)?.[1];
    const action = c.steps?.[1] ?? "";
    const raw =
      marker ??
      (id === "transfer"
        ? action.match(/^Review \$(\d+\.\d\d) /)?.[1]?.replace(".", "")
        : id === "loans"
          ? action.match(/^Enter a \$(\d+) principal/)?.[1]
          : action.match(/\bQA(\d+)\b/)?.[1]);
    const n = Number(raw);
    if (Number.isSafeInteger(n) && n >= rules[id].min && n <= rules[id].max)
      result.set(id, n);
  }
  return result;
}
export function scenario(ask, id, visible, previous) {
  if (!Object.hasOwn(rules, id)) throw Error("Unknown workflow");
  const { fields, unit, expect } = rules[id];
  let { min, max } = rules[id];
  if (Number.isSafeInteger(previous) && previous >= min && previous <= max) {
    const mid = Math.floor((min + max) / 2);
    if (previous <= mid) min = mid + 1;
    else max = mid;
  }
  if (!fields.every((x) => visible.includes(x)))
    throw Error("Missing controls");
  const { value } = ask(
    "Design an informative new " +
      id +
      " test. Visible controls: " +
      fields.join(", ") +
      ". " +
      expect +
      " Choose an integer in " +
      unit +
      " from " +
      min +
      " to " +
      max +
      " inclusive. Prefer unusual boundaries or rounding cases.",
    { value: { type: "integer", minimum: min, maximum: max } },
  );
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw Error("Input outside bounds");
  return value;
}
export function quoteMatches(principal, interest, total) {
  return cents(total) === principal * 100 + cents(interest);
}
async function trial(page, id, value, before) {
  const guard = async () => requireRoute(await page.url(), "bank/" + id);
  const field = async (name) => {
    const el = await page.find(
      { css: 'main [data-testid="' + name + '"]' },
      { timeout: 10000 },
    );
    await guard();
    return el;
  };
  const fill = async (name, text) => (await field(name)).fill(text);
  const read = async (name) => (await field(name)).value();
  const text = async (name) => (await (await field(name)).text()).trim();
  const amount = (value / 100).toFixed(2);
  if (id === "transfer") {
    if (before.checking < value) throw Error("Insufficient balance");
    await (await field("transfer-from")).selectOption(before.from);
    await (await field("transfer-to-own")).click();
    await (await field("transfer-to-account")).selectOption(before.to);
    await fill("transfer-amount", amount);
    if ((await read("transfer-amount")) !== amount)
      throw Error("Amount changed");
    await (await field("transfer-review")).click();
    const reviewed = cents(await text("summary-amount"));
    await (await field("transfer-back")).click();
    const kept = (await read("transfer-amount")) === amount;
    return {
      ok: reviewed === value && kept,
      action: "Review $" + amount + " from Checking to Savings, then use Back.",
      result:
        "Review showed $" +
        (reviewed / 100).toFixed(2) +
        ". Back " +
        (kept ? "kept" : "changed") +
        " the input.",
    };
  }
  if (id === "loans") {
    const initial = await text("quote-total");
    const original = await read("loan-amount");
    await fill("loan-amount", String(value));
    // Quoting can be asynchronous. Do not classify a stale quote as an arithmetic defect.
    let last,
      stable = 0,
      interest,
      total;
    for (let attempt = 0; attempt < 40; attempt++) {
      await wait(150);
      interest = await text("quote-interest");
      total = await text("quote-total");
      if (
        (total !== initial || original === String(value)) &&
        last === interest + "|" + total &&
        total &&
        interest
      ) {
        if (++stable === 2) break;
      } else stable = 0;
      last = interest + "|" + total;
    }
    if (stable < 2) throw Error("Quote did not settle");
    if ((await read("loan-amount")) !== String(value))
      throw Error("Principal changed");

    const ok = quoteMatches(value, interest, total);
    return {
      ok,
      action: "Enter a $" + value + " principal and inspect the quote.",
      result:
        "Principal $" +
        value +
        ", interest " +
        interest +
        ", total " +
        total +
        ".",
    };
  }
  const bills = id === "bills";
  const [first, second] = rules[id].fields;
  const a = bills ? "Vibium Utility" : amount,
    b = "QA" + value;
  await fill(first, a);
  await fill(second, b);
  await (await field(first)).click();
  const keptA = (await read(first)) === a,
    keptB = (await read(second)) === b;
  const labels = bills
    ? ["Payee name", "Reference"]
    : ["Request amount", "Memo"];
  return {
    ok: keptA && keptB,
    action:
      "Enter " +
      a +
      " in " +
      labels[0] +
      " and " +
      b +
      " in " +
      labels[1] +
      ". Return focus to the first field.",
    result:
      labels[0] +
      (keptA ? " retained" : " changed") +
      " its value. " +
      labels[1] +
      (keptB ? " retained" : " changed") +
      " its value.",
  };
}
export async function discover(page, ask, report, stage, prior = new Map()) {
  const history = [];
  const overview = async () => {
    await page.go(bankOrigin + "/app/bank");
    return readBalances(page);
  };
  stage("Read the bank overview");
  const before = await overview();
  for (let i = 0; i < 4; i++) {
    stage("Discover visible bank links");
    requireRoute(await page.url(), "bank");
    const links = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-nav-group="money"] a[href]'))
        .filter((a) => a.checkVisibility() && !a.target)
        .map((a) => a.href),
    );
    const available = eligible(
      links,
      history.map((h) => h.page),
    );
    stage("Choose a new visible workflow");
    const choices =
      i === 0 && available.length > 1
        ? available.filter((id) => id !== prior.keys().next().value)
        : available;
    const id = nextPage(ask, choices, history);
    stage("Inspect " + id + " controls");
    const route = "bank/" + id;
    const link = await page.find({
      css: '[data-nav-group="money"] a[href="/app/' + route + '"]',
    });
    requireRoute(await page.url(), "bank");
    await link.click();
    await page.waitForURL("/app/" + route);
    requireRoute(await page.url(), route);
    await page.find(
      { css: 'main [data-testid="' + rules[id].fields.at(-1) + '"]' },
      { timeout: 12000 },
    );
    const visible = await page.evaluate(() =>
      Array.from(document.querySelectorAll("main [data-testid]"))
        .filter((e) => e.checkVisibility() && !e.disabled)
        .map((e) => e.dataset.testid),
    );
    stage("Generate a " + id + " input from observed controls");
    const value = scenario(ask, id, visible, prior.get(id));
    stage("Exercise the " + id + " draft");
    const { ok, action, result } = await trial(page, id, value, before);
    requireRoute(await page.url(), route);
    stage("Recheck balances after " + id);
    const same = unchanged(before, await overview());
    const actual =
      result +
      (same
        ? " Balances unchanged."
        : " Balances changed without confirmation.");
    report(
      "Discover " + id,
      rules[id].expect + " Balances stay unchanged.",
      actual,
      ok && same,
      [
        "Open " + id + " from the money menu.",
        action,
        "Return to the overview and compare both balances.",
      ],
      false,
      "Input number " +
        value +
        ". Available pages: " +
        available.join(", ") +
        ". Controls: " +
        rules[id].fields.join(", ") +
        ". " +
        action,
    );
    history.push({ page: id, value, ok });
    if (!same) throw Error("Unexpected balance change");
  }
}

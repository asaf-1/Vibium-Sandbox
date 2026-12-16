import { browser } from "vibium";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { automatic } from "../framework/reporting/report.mjs";
const report = automatic("Locator comparison");

// Expected targets are independent of the lookup. The two amount fields look alike.
const targets = [
  [
    "transfer input",
    'form[action="/transfer"] input',
    { label: "Transfer amount" },
    "the Transfer amount field",
  ],
  [
    "bill input",
    'form[action="/bill"] input[name="amount"]',
    { label: "Bill amount" },
    "the Bill amount field",
  ],
  [
    "reference",
    'input[name="reference"]',
    { label: "Reference" },
    "the Reference field",
  ],
  [
    "currency",
    'select[name="currency"]',
    { label: "Display currency" },
    "the Display currency dropdown",
  ],
  [
    "save",
    'form[action="/currency"] button',
    { role: "button", text: "Save settings" },
    "the Save settings button",
  ],
  [
    "schedule",
    'form[action="/bill"] button',
    { role: "button", text: "Schedule bill" },
    "the Schedule bill button",
  ],
];
const html = readFileSync(new URL("./practice.html", import.meta.url), "utf8");
const rows = [];
const bro = await browser.start({ headless: true });
try {
  const page = await bro.page();
  await page.setViewport({ width: 1280, height: 1000 });
  await page.setContent(html);
  // Observe actual click events without submitting forms or opening native menus.
  await page.evaluate(() => {
    window.hit = null;
    document.addEventListener("mousedown", (e) => e.preventDefault());
    document.addEventListener(
      "click",
      (e) => {
        e.preventDefault();
        window.hit = [
          ...document.querySelectorAll("input,select,button"),
        ].indexOf(e.target);
      },
      true,
    );
  });
  const controls = await page.evaluate(() =>
    [...document.querySelectorAll("input,select,button")].map(
      (e) =>
        e.form.getAttribute("action") + " " + (e.name || e.textContent.trim()),
    ),
  );
  const expected = [
    "/transfer amount",
    "/bill amount",
    "/payee reference",
    "/currency currency",
    "/currency Save settings",
    "/bill Schedule bill",
  ];
  const version = await page.evaluate(() => navigator.userAgent);
  console.log(version, controls);
  // Capture all reference images before the first trial. Only local tree/CV engines are allowed.
  const cases = [];
  for (const [i, [target, css, semantic, description]] of targets.entries()) {
    assert.equal(controls.filter((c) => c === expected[i]).length, 1);
    const image = await (await page.find({ css })).screenshot();
    cases.push({
      target,
      want: expected[i],
      options: {
        css: { css },
        labelOrText: semantic,
        roleName: {
          role:
            semantic.role ?? (target === "currency" ? "combobox" : "textbox"),
          name: semantic.label ?? semantic.text,
        },
        description: { description, strategy: "tree" },
        image: { image, strategy: "cv" },
      },
    });
  }
  // Rotate order each round. Time the lookup separately from the click check.
  for (let round = 1; round <= 3; round++) {
    for (const [i, { target, want, options }] of cases.entries()) {
      const methods = Object.keys(options);
      for (let j = 0; j < methods.length; j++) {
        const method = methods[(i + j + round - 1) % methods.length];
        await page.evaluate(() => {
          window.hit = null;
          document.activeElement.blur();
          window.scrollTo(0, 0);
        });
        const row = { round, target, method, want };
        const start = performance.now();
        try {
          const found = await page.find(options[method], { timeout: 1200 });
          row.ms = +(performance.now() - start).toFixed(2);
          await found.click({ timeout: 1200 });
          const index = await page.evaluate(() => window.hit);
          row.actual = controls[index] ?? null;
          row.result =
            row.actual === want
              ? "correct"
              : row.actual
                ? "wrong"
                : "no control";
        } catch (e) {
          row.result = row.ms === undefined ? "lookup error" : "click error";
          row.ms ??= +(performance.now() - start).toFixed(2);
          row.error = e.message.slice(0, 180);
        }
        rows.push(row);
        report({
          kind: row.result === "correct" ? "clean" : "issue",
          name: target + " · " + method,
          source: "Round " + round,
          expected: want,
          actual: row.result + " · " + (row.actual ?? "No control verified"),
        });
        if (round === 1)
          console.log(target, method, row.result, row.actual || row.error);
      }
    }
  }
  mkdirSync("reports", { recursive: true });
  writeFileSync(
    "reports/phase3.json",
    JSON.stringify({ version, rows }, null, 2),
  );
} finally {
  await bro.stop();
}

// Report all lookup times, including timeouts, and the successful-only median.
function median(rows) {
  const times = rows.map((r) => r.ms).sort((a, b) => a - b);
  const mid = Math.floor(times.length / 2);
  return times.length
    ? ((times[mid] + times[times.length - mid - 1]) / 2).toFixed(1)
    : "—";
}
const methods = [...new Set(rows.map((r) => r.method))];
assert.equal(rows.length, targets.length * methods.length * 3);
const lines = [
  "# Phase 3 · Local locator comparison",
  "",
  "Six controls, three rounds each in one 1280 × 1000 headless Chrome session. Lookup timeout 1,200 ms. The click event determines correctness. Times exclude clicks, reference capture and browser startup.",
  "",
  "| Method | Correct | Wrong control | Miss or error | Median ms, all | Median ms, correct |",
  "|---|---:|---:|---:|---:|---:|",
];
for (const method of methods) {
  const group = rows.filter((r) => r.method === method);
  const good = group.filter((r) => r.result === "correct");
  const wrong = group.filter((r) => r.result === "wrong");
  lines.push(
    [
      "",
      method,
      good.length,
      wrong.length,
      group.length - good.length - wrong.length,
      median(group),
      median(good),
      "",
    ]
      .join(" | ")
      .trim(),
  );
}
lines.push(
  "",
  "## Correct clicks out of three",
  "",
  "| Target | " + methods.join(" | ") + " |",
  "|---|" + "---:|".repeat(methods.length),
);
for (const [target] of targets) {
  const counts = methods.map(
    (method) =>
      rows.filter(
        (r) =>
          r.method === method && r.target === target && r.result === "correct",
      ).length,
  );
  lines.push("| " + target + " | " + counts.join(" | ") + " |");
}
lines.push(
  "",
  "CSS uses form and field selectors. labelOrText uses field labels or button role and text. roleName uses role and accessible name. Descriptions use local tree matching. Image matching uses local computer vision and same-session reference screenshots. This measures a static fixture, not robustness across redesigns.",
);
writeFileSync("reports/phase3.md", lines.join("\n") + "\n");
console.log(lines.join("\n"));

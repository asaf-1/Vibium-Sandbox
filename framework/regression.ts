import { browser, type Page } from "vibium";
import { startPractice, type Journey } from "./practice-server.mjs";

// The candidate only sees a browser page. Its expectations never depend on the variant.
export async function withPractice(
  journey: Journey,
  check: (page: Page) => Promise<void>,
) {
  const variant = process.env.VIBIUM_VARIANT ?? "clean";
  if (!["clean", "faulty"].includes(variant))
    throw Error("Unknown test variant");
  const practice = await startPractice();
  try {
    const app = practice.open(journey, variant === "faulty");
    const bro = await browser.start({ headless: true });
    try {
      const page = await bro.page();
      await page.go(app.url);
      await check(page);
    } finally {
      await bro.stop();
    }
  } finally {
    practice.close();
  }
}

// Read the user-visible receipt and, for transfers, both account balances.
export async function readReceipt(page: Page): Promise<string> {
  await page.find({ css: "[role=status]" }, { timeout: 4000 });
  const visible = await page.evaluate(() =>
    Array.from(document.querySelectorAll("p"), (p) => p.innerText),
  );
  return visible.join(" ").replace(/\s+/g, " ").trim();
}

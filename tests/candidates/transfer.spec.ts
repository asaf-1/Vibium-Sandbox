// Generated for review. Only the fixture chooses the variant.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readReceipt, withPractice } from "../../framework/regression.js";

test("A fee-free transfer preserves the combined balance", async () => {
  await withPractice("transfer", async (page) => {
    const input = await page.find({ role: "textbox", name: "Amount in USD" });
    await input.fill("25.00");
    const submit = await page.find({ role: "button", name: "Transfer" });
    await submit.click();

    // Check both the initial receipt and the persisted result.
    const initial = await readReceipt(page);
    await page.reload();
    const reloaded = await readReceipt(page);
    const expected = "Checking $475.00 Savings $125.00 Checking to Savings · USD · No fees Transfer complete. $25.00 transferred.";
    assert.deepEqual([initial, reloaded], [expected, expected]);
  });
});

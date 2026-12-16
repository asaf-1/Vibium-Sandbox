// Generated for review. Only the fixture chooses the variant.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readReceipt, withPractice } from "../../framework/regression.js";

test("German currency uses the correct separators", async () => {
  await withPractice("currency", async (page) => {
    const submit = await page.find({ role: "button", name: "Apply German format" });
    await submit.click();

    // Check both the initial receipt and the persisted result.
    const initial = await readReceipt(page);
    await page.reload();
    const reloaded = await readReceipt(page);
    const expected = "1.234,56 €";
    assert.deepEqual([initial, reloaded], [expected, expected]);
  });
});

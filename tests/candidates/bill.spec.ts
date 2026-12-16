// Generated for review. Only the fixture chooses the variant.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readReceipt, withPractice } from "../../framework/regression.js";

test("A scheduled payment keeps the requested date", async () => {
  await withPractice("bill", async (page) => {
    const input = await page.find({ role: "textbox", name: "Due date YYYY-MM-DD" });
    await input.fill("2027-01-15");
    const submit = await page.find({ role: "button", name: "Schedule payment" });
    await submit.click();

    // Check both the initial receipt and the persisted result.
    const initial = await readReceipt(page);
    await page.reload();
    const reloaded = await readReceipt(page);
    const expected = "City Power · Checking · $40.00 once · 2027-01-15";
    assert.deepEqual([initial, reloaded], [expected, expected]);
  });
});

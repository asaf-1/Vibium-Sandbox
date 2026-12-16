import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
import { submitForm } from "./controls.mjs";
const normalize = (s) => s.replace(/\s+/g, " ").trim();

const text = { type: "string" };

// The model can only choose visible form controls. It never supplies code, selectors or URLs.
export async function observeCase({
  practice,
  root,
  tab,
  ask,
  control,
  bug,
  id,
  replay,
  act,
  capture,
}) {
  const { url, state: c, release } = practice.open(control.fixture, bug);
  try {
    act("open");
    await tab.go(url);
    const before = await tab.evaluate(() => ({
      page: document.body.innerText,
      fields: [...document.querySelectorAll("label")].map((l) => l.innerText),
      buttons: [...document.querySelectorAll("button")].map((b) => b.innerText),
    }));
    const task = control.task;
    if (capture)
      writeFileSync(resolve(root, id + "-before.png"), await tab.screenshot());
    const plan =
      replay ??
      ask(
        task +
          " Choose the exact field label and value (both empty strings if none), exact button name and describe the expected outcome before submitting. UI: " +
          JSON.stringify(before),
        { field: text, value: text, button: text, expected: text },
      );
    await submitForm(tab, control, before, plan, act);
    const read = async () => {
      await tab.find({ css: "[role=status]" }, { timeout: 4000 });
      if (capture)
        return normalize(
          await tab.evaluate(() =>
            Array.from(document.querySelectorAll("p"), (p) => p.innerText).join(
              " ",
            ),
          ),
        );
      return normalize(await (await tab.find({ css: "body" })).text());
    };
    const observed = await read();
    if (capture)
      writeFileSync(resolve(root, id + "-receipt.png"), await tab.screenshot());
    act("reload");
    await tab.reload();
    const reloaded = await read();
    if (c.reads < 2 || (!capture && observed !== reloaded))
      throw Error("The receipt could not be verified after reload.");
    const picture = resolve(root, id + ".png");
    writeFileSync(picture, await tab.screenshot());
    if (capture)
      writeFileSync(
        resolve(root, id + "-observation.json"),
        JSON.stringify({ before, observed, reloaded }, null, 2),
      );
    return {
      plan,
      before,
      observed,
      reloaded,
      picture,
      ledger: c.events[0],
      receipt: c.receipt,
    };
  } finally {
    release();
  }
}

import { browser } from "vibium";
import { join, resolve } from "node:path";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  unlinkSync,
} from "node:fs";
import { loginPage, bankOrigin } from "../framework/bank/connection.mjs";
import { requireRoute } from "../framework/bank/session.mjs";
import { environment } from "../framework/bank/live-coverage.mjs";
import { inspect, measure } from "../framework/bank/visual.mjs";
import { compareImages, snapshot, reference } from "../framework/visual.mjs";
import { begin, record, finish } from "../framework/reporting/report.mjs";
const root = resolve("artifacts/live-visual"),
  approved = join(root, "approved.txt");
const sizes = [
  ["desktop", 1280, 900],
  ["phone", 390, 844],
];
if (process.argv[2] === "--approve" && process.argv.length === 4) {
  const id = process.argv[3];
  const { manifest } = reference(root, id);
  if (manifest.origin !== bankOrigin || manifest.pages.length !== 4)
    throw Error("Invalid live reference");
  writeFileSync(approved, id);
  console.log("Approved", id);
} else {
  if (process.argv.length !== 2) throw Error("Unsupported arguments");
  const dir = begin("Sandbox Bank visual checks", environment);
  const source = "Vibium live visual";
  let bro,
    stage = "Load approved reference";
  try {
    const ref = existsSync(approved)
      ? readFileSync(approved, "utf8").trim()
      : null;
    const base = ref ? reference(root, ref) : null;
    if (base && base.manifest.origin !== bankOrigin) throw Error();
    stage = "Open login";
    bro = await browser.start({ headless: true });
    const page = await bro.page(),
      pages = [],
      images = new Map();
    for (const [screen, width, height] of sizes) {
      await page.setViewport({ width, height });
      await loginPage(page);
      for (const route of ["login", "signup"]) {
        const key = route + "-" + screen;
        stage = "Capture " + key;
        if (route === "signup") {
          const link = await page.find({
            css: '[data-testid="login-signup-link"]',
          });
          requireRoute(await page.url(), "login");
          await link.click();
          await page.waitForURL("/app/signup");
          await page.find(
            { css: '[data-testid="signup-submit"]' },
            { timeout: 12000 },
          );
        }
        requireRoute(await page.url(), route);
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          );
          return true;
        });
        const layout = await page.evaluate(measure);
        if (
          layout.width !== width ||
          (await page.evaluate(() =>
            Array.from(
              document.querySelectorAll(
                "input[type=email],input[type=password]",
              ),
            ).some((el) => el.value),
          ))
        )
          throw Error();
        requireRoute(await page.url(), route);
        images.set(key, await page.screenshot());
        pages.push({ key, screen, width, height, layout });
      }
    }
    const candidate = snapshot(root, { origin: bankOrigin, pages }, images);
    console.log("Candidate", candidate);
    for (const item of pages) {
      const { key, screen, layout } = item;
      stage = "Compare " + key;
      const current = images.get(key),
        problems = inspect(layout);
      const picture = join(dir, key + ".png");
      writeFileSync(picture, current);
      let visual;
      if (base) {
        const before = base.images.get(key);
        const { image, count, width, height } = compareImages(
          before,
          current,
          layout.scroll > layout.width,
        );
        const folder = "evidence/" + key;
        mkdirSync(join(dir, folder), { recursive: true });
        for (const [file, bytes] of Object.entries({
          current,
          reference: before,
          diff: image,
        }))
          writeFileSync(join(dir, folder, file + ".png"), bytes);
        visual = { folder, count, width, height, screen, approved: true, ref };
      }
      const changed = visual?.count > 0;
      const kind = problems.length ? "suspected" : changed ? "issue" : "clean";
      const actual = problems.length
        ? problems.join(" ")
        : "Controls visible without overlap or horizontal overflow.";
      record(dir, {
        source,
        name: key,
        kind,
        picture,
        visual,
        key: "bank-layout-" + key,
        expected:
          "Visible form controls fit without overlap or horizontal scrolling.",
        actual:
          actual +
          (visual
            ? " " + visual.count + " changed pixels against approved reference."
            : " No baseline approved. Layout only.") +
          " Candidate " +
          candidate +
          ".",
        steps: [
          "Open the signed-out " +
            key +
            " page at " +
            item.width +
            " x " +
            item.height +
            ".",
          "Inspect the form controls.",
        ],
        impact: "Customers may struggle to access the form.",
      });
      unlinkSync(picture);
      if (kind !== "clean") process.exitCode = 1;
    }
  } catch {
    process.exitCode = 2;
    record(dir, {
      source,
      kind: "issue",
      name: stage,
      expected: "Capture all four signed-out views.",
      actual:
        "Unable to complete the live capture or validate the reference. No baseline was changed.",
    });
  } finally {
    try {
      await bro?.stop();
    } finally {
      finish(dir, process.exitCode ?? 0);
    }
  }
}

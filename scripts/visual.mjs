import { browser } from "vibium";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { startPractice } from "../framework/practice-server.mjs";
import {
  compareImages,
  inspectLayout,
  measure,
  snapshot,
  reference,
} from "../framework/visual.mjs";
import { automatic } from "../framework/reporting/report.mjs";

const store = resolve("artifacts/visual-references");
const current = join(store, "approved.txt"),
  pending = join(store, "candidate.txt");
const [mode, id] = process.argv.slice(2);
const read = (file) => readFileSync(file, "utf8").trim();
const screens = [
  ["desktop", 1280, 800],
  ["mobile", 390, 844],
];
const names = {
  transfer: "Transfer",
  bill: "Scheduled payment",
  currency: "Currency settings",
};
// Controlled style changes are applied only to separate demo renders.
const faults = [
  ["transfer-desktop", "missing", "button{display:none}"],
  ["bill-desktop", "overlap", "button{transform:translateX(-64px)}"],
  ["currency-desktop", "shift", "form{margin-top:110px}"],
  ["bill-mobile", "overflow", "@media(max-width:480px){input{width:530px}}"],
];
const labels = {
  missing: "Missing control",
  overlap: "Overlapping controls",
  shift: "Layout moved",
  overflow: "Horizontal overflow",
  pixels: "Appearance changed",
};
const impacts = {
  missing: "Users may be unable to complete the action.",
  overlap: "A user could select the wrong control or miss part of a field.",
  shift:
    "The changed position may make this action harder to find. Review whether the move was intentional.",
  overflow: "A phone user may have to scroll sideways to see the entire form.",
  pixels:
    "Review the highlighted region to decide whether the change was intentional.",
};
async function capture(tab, app, key, css = "") {
  const [journey, screen] = key.split("-");
  const [, width, height] = screens.find((s) => s[0] === screen);
  await tab.setViewport({ width, height });
  const fixture = app.open(journey, false);
  await tab.go(fixture.url);
  fixture.release();
  // Only the hard-coded demo cases add a style. Reference captures use the original page.
  if (css)
    await tab.evaluate(
      "document.head.appendChild(document.createElement('style')).textContent=" +
        JSON.stringify(css),
    );
  await tab.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    );
  });
  const geometry = await tab.evaluate(measure);
  if (geometry.width !== width || geometry.height !== height)
    throw Error("Unexpected viewport dimensions");
  return { geometry, image: await tab.screenshot() };
}

async function run() {
  if (mode === "--approve") {
    if (!id || id !== read(pending))
      throw Error(
        "Supply the exact candidate ID after reviewing the evidence.",
      );
    reference(store, id);
    writeFileSync(current, id + "\n");
    console.log("Approved visual reference", id);
    return;
  }
  if (mode && !["--demo", "--capture"].includes(mode))
    throw Error("Unknown visual test option");
  const root = resolve("reports", "visual-" + Date.now());
  const publish = automatic(
    mode === "--demo" ? "Visual regression demo" : "Visual regression",
    "Local practice pages · Chrome",
    root,
  );
  const keys = screens.flatMap(([screen]) =>
    Object.keys(names).map((name) => name + "-" + screen),
  );
  const app = await startPractice();
  let bro;
  try {
    bro = await browser.start({ headless: true });
    const tab = await bro.page();
    const engine = await tab.evaluate(() => navigator.userAgent);
    const creating =
      mode === "--capture" || (!existsSync(current) && !existsSync(pending));
    if (creating) {
      const pages = [],
        images = new Map();
      for (const key of keys) {
        const { geometry, image } = await capture(tab, app, key);
        if (inspectLayout(geometry, geometry).length)
          throw Error("Reference has layout problems on " + key);
        pages.push({ key, geometry });
        images.set(key, image);
      }
      const candidate = snapshot(store, { engine, pages }, images);
      reference(store, candidate);
      writeFileSync(pending, candidate + "\n");
    }
    const approved = !creating && existsSync(current);
    const ref = read(approved ? current : pending);
    const { manifest, images } = reference(store, ref);
    console.log(
      approved ? "Approved reference" : "Candidate awaiting review",
      ref,
    );
    if (engine !== manifest.engine)
      throw Error(
        "The browser version changed. Capture a new candidate for review.",
      );
    const trials = keys.map((key) => [key, null, ""]);
    if (mode === "--demo") trials.push(...faults);
    let missed = false;
    for (const [key, seed, css] of trials) {
      const [journey, screen] = key.split("-");
      const before = images.get(key);
      const baseline = manifest.pages.find((p) => p.key === key);
      if (!baseline || !before) throw Error("Missing reference for " + key);
      const { geometry, image } = await capture(tab, app, key, css);
      const { image: diff, ...stats } = compareImages(
        before,
        image,
        geometry.scrollWidth > geometry.width,
      );
      const problems = inspectLayout(baseline.geometry, geometry);
      if (!problems.length && stats.count >= 24)
        problems.push({
          type: "pixels",
          message: "The rendered colors or text changed.",
        });
      const type = problems[0]?.type;
      const detected = seed && type === seed;
      if (seed && !detected) missed = true;
      const label = names[journey] + " · " + screen;
      const source = label + " · " + geometry.width + " × " + geometry.height;
      const folder = "evidence/" + key + (seed ? "-" + seed : "");
      mkdirSync(join(root, folder), { recursive: true });
      for (const [name, bytes] of Object.entries({
        reference: before,
        current: image,
        diff,
      }))
        writeFileSync(join(root, folder, name + ".png"), bytes);
      const visual = { folder, ref, approved, screen, ...stats, problems };
      const name = type ? labels[type] + " · " + label : label;
      const actual =
        (problems.map((p) => p.message).join(" ") ||
          "Layout matches the reference.") +
        (stats.croppedRows
          ? " The scrollbar removed " +
            stats.croppedRows +
            " rows from the capture. Only the shared area was compared."
          : "");
      publish({
        seeded: Boolean(seed),
        score: seed ? (detected ? "detected" : "missed") : undefined,
        kind: detected
          ? "confirmed"
          : type
            ? "suspected"
            : seed
              ? "issue"
              : "clean",
        name,
        source,
        visual,
        expected:
          "Controls should match the reference layout, remain visible and fit the viewport.",
        actual: seed && !type ? "A planted change went undetected." : actual,
        impact: impacts[type],
        steps: [
          "Open the local " +
            names[journey].toLowerCase() +
            " page at " +
            geometry.width +
            " × " +
            geometry.height +
            ".",
          ...(seed
            ? ["Run the " + seed + " example with npm run visual:demo."]
            : []),
          "Compare the current page with the reference and look at the highlighted pixels.",
        ],
      });
      if (type || seed) process.exitCode = 1;
      console.log(
        key,
        seed ?? "control",
        type ?? "matched",
        stats.count,
        "changed pixels",
      );
    }
    if (missed)
      throw Error(
        "At least one demo fault did not receive the expected diagnosis.",
      );
  } catch (error) {
    publish({
      kind: "issue",
      name: "Visual check interrupted",
      actual: error.message,
    });
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    app.close();
    await bro?.stop();
  }
}
await run();

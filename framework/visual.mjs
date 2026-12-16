import { PNG } from "pngjs";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";

// Ignore tiny changes in color, but preserve localized changes to a small control.
export function compareImages(before, after, overflow = false) {
  const a = PNG.sync.read(before),
    b = PNG.sync.read(after);
  // Chrome excludes the horizontal scrollbar from the PNG. Never rescale either image.
  const croppedRows = a.height - b.height;
  if (
    a.width !== b.width ||
    (croppedRows !== 0 && (!overflow || croppedRows < 0 || croppedRows > 24))
  )
    throw Error(
      "Screenshot dimensions changed. Check browser zoom and viewport.",
    );
  const { width, height } = b;
  const diff = new PNG({ width, height });
  let count = 0,
    left = width,
    top = height,
    right = -1,
    bottom = -1;
  for (let p = 0; p < width * height; p++) {
    const i = p * 4;
    const changed = [0, 1, 2, 3].some(
      (n) => Math.abs(a.data[i + n] - b.data[i + n]) > 16,
    );
    if (changed) {
      const x = p % width,
        y = Math.floor(p / width);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
      count++;
      diff.data[i] = 219;
      diff.data[i + 1] = 22;
      diff.data[i + 2] = 75;
    } else {
      const shade = Math.round(
        172 + 0.1 * (b.data[i] + b.data[i + 1] + b.data[i + 2]),
      );
      diff.data.fill(shade, i, i + 3);
    }
    diff.data[i + 3] = 255;
  }
  return {
    count,
    width,
    height,
    croppedRows,
    bounds: count ? { left, top, right, bottom } : null,
    image: PNG.sync.write(diff),
  };
}

// Runs in the browser. Return only visible form geometry and readable control names.
export function measure() {
  const controls = [];
  for (const el of document.querySelectorAll("h1,p,label,input,button")) {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    if (
      !box.width ||
      !box.height ||
      style.visibility !== "visible" ||
      Number(style.opacity) === 0
    )
      continue;
    const name =
      el.tagName === "INPUT"
        ? el.labels[0]?.innerText + " field"
        : el.innerText;
    controls.push({
      name,
      tag: el.tagName,
      x: Math.round(box.x),
      y: Math.round(box.y),
      w: Math.round(box.width),
      h: Math.round(box.height),
    });
  }
  return {
    width: innerWidth,
    height: innerHeight,
    scrollWidth: document.documentElement.scrollWidth,
    controls,
  };
}

export function inspectLayout(ref, current) {
  const problems = [];
  if (current.scrollWidth > current.width + 1)
    problems.push({
      type: "overflow",
      message:
        "The page extends " +
        (current.scrollWidth - current.width) +
        " pixels past the right edge.",
    });
  for (const old of ref.controls) {
    const now = current.controls.find(
      (c) => c.tag === old.tag && c.name === old.name,
    );
    if (!now)
      problems.push({
        type: "missing",
        message:
          "The " +
          old.name +
          (old.tag === "BUTTON" ? " button" : "") +
          " is missing or hidden.",
      });
    else if (Math.abs(old.x - now.x) > 3 || Math.abs(old.y - now.y) > 3)
      problems.push({
        type: "shift",
        message:
          old.name +
          " moved from (" +
          old.x +
          ", " +
          old.y +
          ") to (" +
          now.x +
          ", " +
          now.y +
          ") in pixels.",
      });
  }
  const items = current.controls.filter((c) =>
    ["BUTTON", "INPUT"].includes(c.tag),
  );
  for (const [i, a] of items.entries())
    for (const b of items.slice(i + 1)) {
      const dx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const dy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (dx > 1 && dy > 1)
        problems.unshift({
          type: "overlap",
          message:
            a.name +
            " and " +
            b.name +
            " overlap by " +
            dx +
            " × " +
            dy +
            " pixels.",
        });
    }
  return problems;
}

// Reference sets are immutable. Hash both the PNG contents and the measured control positions.
export function snapshot(root, manifest, images) {
  const meta = JSON.stringify(manifest, null, 2);
  const hash = createHash("sha256").update(meta);
  for (const item of manifest.pages) hash.update(images.get(item.key));
  const id = hash.digest("hex").slice(0, 16);
  const folder = join(root, id);
  if (!existsSync(folder)) {
    mkdirSync(folder, { recursive: true });
    for (const [key, buffer] of images)
      writeFileSync(join(folder, key + ".png"), buffer, { flag: "wx" });
    writeFileSync(join(folder, "manifest.json"), meta, { flag: "wx" });
  }
  return id;
}
export function reference(root, id) {
  if (!/^[0-9a-f]{16}$/.test(id)) throw Error("Invalid visual reference ID");
  const dir = join(root, id);
  const meta = readFileSync(join(dir, "manifest.json"), "utf8");
  const manifest = JSON.parse(meta);
  const hash = createHash("sha256").update(meta);
  const images = new Map();
  for (const item of manifest.pages) {
    if (!/^[a-z]+-[a-z]+$/.test(item.key))
      throw Error("Invalid reference page");
    const bytes = readFileSync(join(dir, item.key + ".png"));
    hash.update(bytes);
    images.set(item.key, bytes);
  }
  if (hash.digest("hex").slice(0, 16) !== id)
    throw Error("The reference has been modified. Capture a new candidate.");
  return { manifest, images };
}

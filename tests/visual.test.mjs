import test from "node:test";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  compareImages,
  inspectLayout,
  reference,
  snapshot,
} from "../framework/visual.mjs";

function solid(height = 40) {
  const img = new PNG({ width: 20, height });
  img.data.fill(255);
  return img;
}
const encode = (img) => PNG.sync.write(img);
test("pixel comparison counts a localized change and tolerates small color variation", () => {
  const img = solid();
  const before = encode(img);
  img.data[0] = 239;
  const offset = (3 * 20 + 2) * 4;
  img.data[offset] = 238;
  const diff = compareImages(before, encode(img));
  assert.equal(diff.count, 1);
  assert.deepEqual(diff.bounds, { left: 2, right: 2, top: 3, bottom: 3 });
  assert.deepEqual(
    [...PNG.sync.read(diff.image).data.subarray(offset, offset + 4)],
    [219, 22, 75, 255],
  );
});

test("only a measured overflow can account for the scrollbar height difference", () => {
  const a = encode(solid()),
    b = encode(solid(25));
  assert.throws(() => compareImages(a, b), /dimensions/);
  assert.throws(() => compareImages(a, encode(solid(10)), true), /dimensions/);
  const diff = compareImages(a, b, true);
  assert.equal(diff.croppedRows, 15);
  assert.equal(diff.count, 0);
});

test("layout measurements distinguish missing, overlapping, shifted and overflowing controls", () => {
  const field = { tag: "INPUT", name: "Amount", x: 0, y: 0, w: 120, h: 40 };
  const button = { tag: "BUTTON", name: "Submit", x: 125, y: 0, w: 90, h: 40 };
  const ref = { width: 390, scrollWidth: 390, controls: [field, button] };
  const detect = (changes) =>
    inspectLayout(ref, { ...ref, ...changes }).map((p) => p.type);
  assert.deepEqual(detect({}), []);
  assert.deepEqual(detect({ controls: [field] }), ["missing"]);
  assert.deepEqual(detect({ controls: [field, { ...button, x: 100 }] }), [
    "overlap",
    "shift",
  ]);
  assert.deepEqual(detect({ controls: [field, { ...button, y: 10 }] }), [
    "shift",
  ]);
  assert.deepEqual(detect({ scrollWidth: 553 }), ["overflow"]);
});

test("reference snapshots are repeatable and reject modified evidence", () => {
  mkdirSync("artifacts", { recursive: true });
  const store = mkdtempSync("artifacts/visual-check-");
  const manifest = {
    pages: [{ key: "bill-mobile", geometry: { width: 20, height: 40 } }],
  };
  const images = new Map([["bill-mobile", encode(solid())]]);
  const id = snapshot(store, manifest, images);
  assert.equal(snapshot(store, manifest, images), id);
  assert.deepEqual(reference(store, id).manifest, manifest);
  assert.throws(() => reference(store, "../other"), /Invalid/);
  writeFileSync(join(store, id, "bill-mobile.png"), "changed");
  assert.throws(() => reference(store, id), /modified/);
});

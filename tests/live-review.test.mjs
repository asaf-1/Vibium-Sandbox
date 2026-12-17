import { test } from "node:test";
import assert from "node:assert/strict";
import { inspect } from "../framework/bank/visual.mjs";
import { candidates, replay } from "../framework/bank/review.mjs";
import { command } from "../framework/center/missions.mjs";
test("live layout checks distinguish hidden, clipped and overlapping controls", () => {
  const a = { id: "a", left: 0, right: 40, top: 0, bottom: 30, visible: true };
  const layout = {
    width: 100,
    scroll: 100,
    controls: [a, { ...a, id: "b", left: 42, right: 90 }],
  };
  assert.deepEqual(inspect(layout), []);
  assert.equal(
    inspect({
      ...layout,
      scroll: 110,
      controls: [a, { ...a, id: "b", right: 110 }, { id: "c", visible: false }],
    }).length,
    4,
  );
  assert.throws(() => command({ mode: "visual", approve: true }, {}));
});
test("verification can only repeat eligible live findings and never declares a fix", () => {
  const bug = { id: "BUG-0123456789", title: "Layout" };
  const first = { workflow: "visual", id: "a", bugs: [bug] };
  const input = { mode: "liveVerify", bug: bug.id, run: "a" };
  assert.equal(replay(input, [first]).workflow, "visual");
  for (const history of [
    [],
    [{ ...first, bugs: [] }],
    [{ ...first, workflow: "transfer" }],
  ])
    assert.throws(() => replay(input, history));
  assert.throws(() => replay({ ...input, script: "other" }, [first]));
  const next = { ...first, id: "b", verify: bug.id };
  assert.equal(candidates([next, first])[0].status, "Reproduced");
  assert.equal(
    candidates([{ ...next, bugs: [] }, first])[0].status,
    "Inconclusive",
  );
  assert.equal(
    candidates([{ ...next, bugs: [], passed: true }, first])[0].status,
    "Not reproduced",
  );
  assert.equal(
    candidates([{ ...next, verify: null, bugs: [], passed: true }, first])[0]
      .status,
    "Suspected",
  );
});

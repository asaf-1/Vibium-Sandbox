export function reviewLive(r) {
  const issues = r.checks.filter(
    (c) => c.kind === "issue" || c.kind === "suspected",
  );
  return {
    verify: /^BUG-[A-F0-9]{10}$/.test(r.verify) ? r.verify : null,
    observations: issues.map((c) => ({
      name: c.name,
      expected: c.expected,
      actual: c.actual,
      kind: c.kind,
    })),
    bugs: r.findings
      .filter((f) => /^BUG-[A-F0-9]{10}$/.test(f.id))
      .map((f) => ({
        id: f.id,
        title: f.title,
        steps: f.steps,
        impact: f.impact,
      })),
  };
}
export function candidates(history) {
  const seen = new Map();
  for (const r of [...history].reverse()) {
    for (const bug of r.bugs) {
      const item = seen.get(bug.id) ?? {
        ...bug,
        workflow: r.workflow,
        count: 0,
      };
      item.count++;
      item.run = r.id;
      item.status =
        r.verify === bug.id
          ? "Reproduced"
          : item.count > 1
            ? "Recurring"
            : "Suspected";
      item.replay = ["visual", "regression"].includes(r.workflow);
      item.candidate = item.replay
        ? "Run npm run bank:" +
          r.workflow +
          " on a fresh browser and check whether " +
          bug.id +
          " recurs."
        : "Review the original evidence before designing an isolated replay.";
      seen.set(bug.id, item);
    }
    const item = seen.get(r.verify);
    if (
      item &&
      item.workflow === r.workflow &&
      !r.bugs.some((b) => b.id === r.verify)
    ) {
      item.status = r.passed ? "Not reproduced" : "Inconclusive";
    }
    if (item && item.workflow === r.workflow) item.lastReplay = r.id;
  }
  return [...seen.values()];
}
export function replay(input, history) {
  if (Object.keys(input).length !== 3)
    throw Error("Replay accepts only a saved finding.");
  const item = candidates(history).find(
    (f) => f.run === input.run && f.id === input.bug && f.replay,
  );
  if (!item) throw Error("No matching live finding is available for replay.");
  return item;
}

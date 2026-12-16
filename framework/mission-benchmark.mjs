const journeys = ["transfer", "payment", "currency"];

export function benchmark(runs) {
  if (!runs.length || new Set(runs.map((r) => r.id)).size !== runs.length)
    throw Error("Select distinct mission runs.");
  const rows = [];
  let milliseconds = 0,
    decisions = 0,
    actions = 0;
  const tokens = { input: 0, cached: 0, output: 0 };
  for (const { id, plan, summary, scores, usage } of runs) {
    const elapsed = Date.parse(summary.finished) - Date.parse(summary.started);
    if (
      !/^explore-\d+$/.test(id) ||
      summary.id !== id ||
      summary.title !== "Codex mission exploration" ||
      !["Completed", "Needs review"].includes(plan.status) ||
      !Number.isFinite(elapsed) ||
      elapsed < 0 ||
      !plan.fixtureBuild ||
      plan.fixtureBuild !== runs[0].plan.fixtureBuild ||
      scores.length !== 6 ||
      plan.scope.journeys.length !== 3 ||
      !journeys.every((j) => plan.scope.journeys.includes(j))
    )
      throw Error(
        "Require finished three-workflow missions on the same fixture build.",
      );
    milliseconds += elapsed;
    decisions += plan.decisions;
    actions += plan.actions.length;
    for (const key of Object.keys(tokens)) {
      if (tokens[key] === null) continue;
      if (
        !usage ||
        usage.length !== plan.decisions ||
        !usage.every((u) => Number.isSafeInteger(u[key]) && u[key] >= 0)
      )
        tokens[key] = null;
      else tokens[key] += usage.reduce((n, u) => n + u[key], 0);
    }
    const seen = new Set();
    for (const s of scores) {
      const journey =
        s.journey === "bill" ? "payment" : (s.journey ?? "transfer");
      const planted =
        s.variant === "planted" ? true : s.variant === "clean" ? false : s.bug;
      const key = journey + ":" + planted;
      const expected = planted
        ? s.finding.defect
          ? "detected"
          : "missed"
        : s.finding.defect
          ? "false alarm"
          : "clean";
      if (
        !journeys.includes(journey) ||
        seen.has(key) ||
        typeof planted !== "boolean" ||
        typeof s.finding.defect !== "boolean" ||
        typeof s.reproduced !== "boolean" ||
        (s.score !== expected && s.score !== "inconclusive")
      )
        throw Error("Invalid or duplicate trial in " + id);
      seen.add(key);
      rows.push({
        id,
        journey,
        planted,
        score: s.score,
        reproduced: s.reproduced,
      });
    }
  }
  function count(set) {
    const n = (score) => set.filter((r) => r.score === score).length;
    return {
      trials: set.length,
      detected: n("detected"),
      missed: n("missed"),
      clean: n("clean"),
      falseAlarms: n("false alarm"),
      inconclusive: n("inconclusive"),
      reproduced: set.filter((r) => r.score === "detected" && r.reproduced)
        .length,
    };
  }
  return {
    fixtureBuild: runs[0].plan.fixtureBuild,
    runs: runs.map((r) => ({ id: r.id, status: r.plan.status })),
    total: count(rows),
    workflows: Object.fromEntries(
      journeys.map((j) => [j, count(rows.filter((r) => r.journey === j))]),
    ),
    milliseconds,
    decisions,
    actions,
    tokens,
  };
}

export function markdown(b) {
  const t = b.total;
  const value = (n) => n ?? "unavailable";
  const line = (name, r) =>
    [
      name,
      r.trials,
      r.detected,
      r.missed,
      r.clean,
      r.falseAlarms,
      r.inconclusive,
      r.reproduced,
    ].join(" | ");
  return [
    "# Vibium mission benchmark",
    "",
    "Vibium detected " +
      t.detected +
      " of " +
      t.trials / 2 +
      " planted defects. " +
      t.reproduced +
      " of those detections repeated on a fresh page. It flagged " +
      t.falseAlarms +
      " of " +
      t.trials / 2 +
      " clean cases incorrectly. " +
      t.inconclusive +
      " trials were inconclusive.",
    "",
    "Workflow | Trials | Detected | Missed | Correctly cleared | False alarms | Inconclusive | Reproduced",
    "--- | ---: | ---: | ---: | ---: | ---: | ---: | ---:",
    ...Object.entries(b.workflows).map(([name, r]) => line(name, r)),
    line("Total", t),
    "",
    "## Time and usage",
    "",
    "- Combined mission time including replays and regression checks was " +
      (b.milliseconds / 1000).toFixed(1) +
      " seconds.",
    "- " +
      b.decisions +
      " Codex decisions and " +
      b.actions +
      " recorded browser actions including replays.",
    "- CLI tokens reported for input (including cached), cached input and output were " +
      [b.tokens.input, b.tokens.cached, b.tokens.output].map(value).join(", ") +
      " respectively.",
    "",
    "## Evidence",
    "",
    ...b.runs.map(
      ({ id, status }) =>
        "- [" + id + "](../" + id + "/index.html) — " + status,
    ),
    "",
    "Each workflow uses one clean and one planted case per round in randomized order. Only the initial decisions count toward detection. Inconclusive trials remain separate from misses and false alarms. This measures classification on known simulations. It cannot predict performance on new defects or the live bank.",
    "",
  ].join("\n");
}

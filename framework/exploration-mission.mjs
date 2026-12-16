import { fixtureBuild } from "./bank/build.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { missionScope, planningContext, validatePlan } from "./mission.mjs";
import { controls, formActions } from "./bank/controls.mjs";

// Only normalized objectives enter the prompt. Never pass through arbitrary user text.
export function explorationScope(text) {
  const scope = missionScope(text);
  if (scope.mode !== "explore")
    throw Error(
      "Only exploration missions can run. Use Explore followed by a supported workflow.",
    );
  const focus = [];
  if (
    /\b(duplicat\w*|disappear\w*|money|balances?|lost|conservation)\b/i.test(
      text,
    )
  )
    focus.push("balance conservation");
  if (/\b(persist\w*|refresh\w*|reload\w*|saved)\b/i.test(text))
    focus.push("persistence");
  if (/\b(dates?|schedule\w*)\b/i.test(text)) focus.push("calendar date");
  if (/\b(format\w*|separators?)\b/i.test(text))
    focus.push("display formatting");
  return {
    ...scope,
    focus,
    executionEnabled: true,
    limits: {
      ...scope.limits,
      decisions: 1 + 3 * scope.journeys.length,
      attemptsPerJourney: 4,
      maxActions: scope.limits.maxActions * 2,
      candidateChecks: 2 * scope.journeys.length,
    },
  };
}

// Two blind trials per workflow, each with at most one fresh replay.
// Candidate verification is a separate fixed pair of trusted regression checks.
export function prepareMission(scope, ask, root, kitRoot = process.cwd()) {
  const { prompt, properties, sources } = planningContext(scope, kitRoot);
  const file = join(root, "plan.json");
  const state = {
    scope,
    sources,
    decisions: 0,
    actions: [],
    candidateChecks: 0,
    fixtureBuild: fixtureBuild(),
    status: "Planning",
  };
  const save = () => writeFileSync(file, JSON.stringify(state, null, 2) + "\n");
  function decide(message, schema) {
    if (state.decisions >= scope.limits.decisions)
      throw Error("Mission decision limit reached.");
    state.decisions++;
    save();
    return ask(message, schema);
  }
  try {
    const { first, ...answer } = decide(
      prompt +
        " Choose the highest priority workflow to start with from the selected journeys. Return its key in first.",
      { ...properties, first: { type: "string", enum: scope.journeys } },
    );
    state.plan = validatePlan(scope, answer);
    if (!scope.journeys.includes(first))
      throw Error("Unapproved starting workflow.");
    state.status = "Running";
    state.order = [first];
    save();
  } catch (e) {
    state.status = "Blocked";
    save();
    throw e;
  }
  const pending = new Set(scope.journeys);
  const counts = new Map();
  return {
    decide,
    get current() {
      return state.order.at(-1);
    },
    get remaining() {
      return [...pending].filter((j) => j !== this.current);
    },
    get expected() {
      return state.plan.find((p) => p.journey === this.current).expected;
    },
    next(key) {
      if (!this.remaining.includes(key))
        throw Error("Unapproved next workflow.");
      pending.delete(this.current);
      state.order.push(key);
      save();
    },
    attempt(id) {
      const j = this.current;
      const n = (counts.get(j) ?? 0) + 1;
      if (n > scope.limits.attemptsPerJourney)
        throw Error("Mission attempt limit reached.");
      counts.set(j, n);
      const actions = formActions(controls[j]);
      let index = 0;
      return (action) => {
        if (
          state.actions.length >= scope.limits.maxActions ||
          actions[index] !== action
        )
          throw Error("Unapproved action or exhausted mission budget.");
        index++;
        state.actions.push({ id, journey: j, action });
        save();
      };
    },
    reserveChecks() {
      if (state.candidateChecks + 2 > scope.limits.candidateChecks)
        throw Error("Candidate check limit reached.");
      state.candidateChecks += 2;
      save();
    },
    finish(status) {
      state.status = status;
      save();
    },
  };
}

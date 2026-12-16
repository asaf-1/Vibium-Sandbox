import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";

function register(features) {
  const rules = Object.create(null),
    ids = new Set(),
    aliases = new Set();
  for (const f of structuredClone(features)) {
    if (
      !/^[a-z][a-z0-9_]*$/.test(f.key) ||
      typeof f.key !== "string" ||
      typeof f.id !== "string" ||
      !/^[A-Z][A-Z0-9]*-[0-9]+$/.test(f.id) ||
      ids.has(f.id) ||
      rules[f.key]
    )
      throw Error("Invalid or duplicate feature identity");
    if (
      !Array.isArray(f.aliases) ||
      !f.aliases.length ||
      !Array.isArray(f.actions) ||
      !Array.isArray(f.inputs) ||
      !f.actions?.length ||
      f.actions.some((a) => !["open", "fill", "submit", "reload"].includes(a))
    )
      throw Error("Invalid feature actions or inputs");
    if (
      !f.expected ||
      Array.isArray(f.expected) ||
      typeof f.expected !== "object" ||
      !Object.keys(f.expected).length ||
      Object.values(f.expected).some(
        (v) =>
          !["string", "boolean"].includes(typeof v) && !Number.isSafeInteger(v),
      )
    )
      throw Error("Invalid feature expectation");
    for (const a of f.aliases) {
      if (!/^[a-z0-9]+( [a-z0-9]+)*$/.test(a) || aliases.has(a))
        throw Error("Invalid or duplicate feature alias");
      aliases.add(a);
    }
    ids.add(f.id);
    rules[f.key] = f;
  }
  return rules;
}
const modes = {
  explore: "exploratory-testing",
  verify: "bug-verification",
  investigate: "failure-investigation",
  report: "defect-reporting",
};
export function createPlanner(profile) {
  const rules = register(profile.features);
  function missionScope(text) {
    if (
      typeof text !== "string" ||
      !text.trim() ||
      text.length > 400 ||
      /[\r\n/:\\@<>`]|[a-z]\.[a-z]|\b(external|production|live|credentials?|password|login|remote|upload|delete|shell|execute|ignore|websites?|urls?|agents-sandbox|verteil|jira|github)\b/i.test(
        text,
      )
    )
      throw Error(
        "Use a short local mission without links, credentials or external targets.",
      );
    const intent = text
      .trim()
      .match(
        /^(explore|check|test|verify|reproduce|investigate|explain|report|document)\b/i,
      )?.[1]
      .toLowerCase();
    if (!intent)
      throw Error("Start with Explore, Verify, Investigate or Report.");
    const mode = ["verify", "reproduce"].includes(intent)
      ? "verify"
      : ["investigate", "explain"].includes(intent)
        ? "investigate"
        : ["report", "document"].includes(intent)
          ? "report"
          : "explore";
    const normalized =
      " " +
      text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim() +
      " ";
    const journeys = Object.keys(rules).filter((j) =>
      rules[j].aliases.some((a) => normalized.includes(" " + a + " ")),
    );
    if (!journeys.length)
      throw Error(
        "Choose a supported workflow from " + Object.keys(rules).join(", "),
      );
    const supported = journeys.flatMap((j) => rules[j].inputs);
    if (
      (text.match(/-?\d{4}-\d{2}-\d{2}|-?\d+(?:[.,]\d+)*/g) || []).some(
        (n) => !supported.includes(n),
      )
    )
      throw Error("The requested values are outside the approved fixtures.");
    const skills = [...new Set([modes[mode], modes.report])];
    const attempts = mode === "explore" || mode === "verify" ? 2 : 0;
    const maxActions = journeys.reduce(
      (n, j) => n + rules[j].actions.length * attempts,
      0,
    );
    return {
      mode,
      journeys,
      skills,
      environment: profile.environment,
      featureIds: journeys.map((j) => rules[j].id),
      limits: {
        decisions: 1,
        attemptsPerJourney: attempts,
        maxActions,
        decisionTimeoutMs: 90000,
      },
      executionEnabled: false,
    };
  }

  // Resolve only known companion paths. A fresh public clone may lack the private kit.
  function planningContext(scope, root = process.cwd()) {
    const files = [
      ...scope.skills.map((s) => ".agents/skills/" + s + "/SKILL.md"),
      ...profile.guides.common,
      ...scope.journeys.flatMap((j) =>
        rules[j].guide ? [rules[j].guide] : [],
      ),
      ...(profile.guides[scope.mode] ?? []),
    ];
    const sources = [...new Set(files)].map((file) => {
      let text;
      try {
        if (
          !/^(?:runbooks\/[a-z0-9-]+\.md|\.agents\/skills\/[a-z0-9-]+\/SKILL\.md)$/.test(
            file,
          )
        )
          throw Error();
        const path = resolve(root, file);
        if (realpathSync(path) !== path) throw Error();
        text = readFileSync(path, "utf8").replaceAll("\r\n", "\n").trim();
      } catch {
        throw Error(
          "Missing or redirected private companion " +
            file +
            ". Install the local QA kit first.",
        );
      }
      text = profile.excerpt(file, text);
      if (!text || text.length > 12000)
        throw Error("Invalid companion " + file);
      return {
        file,
        text,
        sha256: createHash("sha256").update(text).digest("hex"),
      };
    });
    const properties = {};
    for (const j of scope.journeys) {
      const fields = rules[j].expected;
      properties[j] = {
        type: "object",
        properties: Object.fromEntries(
          Object.entries(fields).map(([k, v]) => [
            k,
            { type: typeof v === "number" ? "integer" : typeof v },
          ]),
        ),
        required: Object.keys(fields),
        additionalProperties: false,
      };
    }
    // Only normalized scope is sent. Free text, test variants and prior reports stay out.
    const prompt =
      "Planning only. No browser has run. Use the supplied procedures to state the healthy outcome for each selected journey. " +
      profile.guidance +
      " Never claim an observation or run a command. Scope " +
      JSON.stringify(scope) +
      "\n" +
      sources.map((s) => s.text).join("\n");
    return {
      prompt,
      properties,
      sources: sources.map(({ file, sha256 }) => ({ file, sha256 })),
    };
  }

  function validatePlan(scope, answer) {
    const sameKeys = (a, b) =>
      a &&
      typeof a === "object" &&
      !Array.isArray(a) &&
      Object.keys(a).length === Object.keys(b).length &&
      Object.keys(b).every((k) => Object.hasOwn(a, k));
    if (
      !sameKeys(
        answer,
        Object.fromEntries(scope.journeys.map((j) => [j, true])),
      )
    )
      throw Error("Unexpected journey selection.");
    return scope.journeys.map((j) => {
      const rule = rules[j],
        expected = { ...rule.expected };
      const actual = answer[j];
      if (
        !sameKeys(actual, expected) ||
        Object.keys(expected).some((k) => actual[k] !== expected[k])
      )
        throw Error("Codex expectation disagrees with the " + j + " rule.");
      return {
        journey: j,
        featureId: rule.id,
        expected,
        allowedActions: scope.limits.attemptsPerJourney
          ? [...rule.actions]
          : [],
        evidence: scope.limits.attemptsPerJourney
          ? [
              "initial state",
              "receipt",
              "reloaded receipt",
              "fresh replay if needed",
            ]
          : ["existing report", "linked evidence"],
      };
    });
  }

  return { missionScope, planningContext, validatePlan };
}

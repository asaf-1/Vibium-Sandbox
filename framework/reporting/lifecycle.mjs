import { timeline } from "./analytics.mjs";
// Fold one observation per finding per run. Replays are evidence, not new runs.
export function lifecycle(history) {
  const records = new Map(),
    sources = new Map();
  const verified = new Map(
    timeline(history, "reports").map((r) => [
      r.id,
      r.rows.filter((row) => row.verified).map((row) => row.verified),
    ]),
  );
  const validBuild = (value) => /^[a-f0-9]{64}$/.test(value);
  for (const r of [...history].sort((a, b) =>
    a.started.localeCompare(b.started),
  )) {
    if (r.investigation) continue;
    const v = r.verification;
    if (v) {
      const item = sources.get(v.run + "|" + v.bug);
      if (
        !item ||
        item.target !== r.target ||
        item.environment !== r.environment ||
        v.seeded !== item.planted
      )
        continue;
      const fixed =
        v.status === "Verified fixed" &&
        !item.planted &&
        v.valid === 2 &&
        v.matches === 0 &&
        v.blocked === 0 &&
        r.exitCode === 0 &&
        r.target &&
        r.verify === v.bug &&
        validBuild(v.originalBuild) &&
        validBuild(v.build) &&
        v.originalBuild !== v.build &&
        item.last === v.run;
      if (fixed) item.state = "Fixed";
      else if (v.status === "Still reproducible" && v.matches > 0) {
        if (item.state === "Fixed") item.state = "Reopened";
      } else continue;
      item.events.push({
        run: r.id,
        date: r.started,
        state: fixed
          ? "Fixed"
          : item.state === "Reopened"
            ? "Reopened"
            : "Reproduced",
      });
      continue;
    }
    for (const id of verified.get(r.id) ?? []) {
      const item = records.get(
        JSON.stringify([id, r.target, r.environment, false]),
      );
      if (
        item &&
        item.state !== "Fixed" &&
        r.target &&
        r.verify === id &&
        r.exitCode === 0 &&
        !r.findings.some((f) => f.id === id)
      ) {
        item.state = "Fixed";
        item.events.push({ run: r.id, date: r.started, state: "Fixed" });
      }
    }
    for (const f of r.findings) {
      if (!/^BUG-[A-F0-9]{10}$/.test(f.id)) continue;
      const planted =
        f.kind === "confirmed" ||
        r.checks.some((c) => c.finding === f.id && c.seeded);
      const key = JSON.stringify([f.id, r.target, r.environment, planted]);
      const item = records.get(key) ?? {
        id: f.id,
        title: f.title,
        target: r.target,
        environment: r.environment,
        planted,
        events: [],
        count: 0,
      };
      if (item.last === r.id) continue;
      item.state = !item.count
        ? "New"
        : item.state === "Fixed"
          ? "Reopened"
          : "Recurring";
      item.last = r.id;
      item.count++;
      item.events.push({ run: r.id, date: r.started, state: item.state });
      records.set(key, item);
      sources.set(r.id + "|" + f.id, item);
    }
  }
  return [...records.values()]
    .map(({ target, ...item }) => item)
    .sort((a, b) => b.events.at(-1).date.localeCompare(a.events.at(-1).date));
}

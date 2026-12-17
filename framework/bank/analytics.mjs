export function median(values) {
  const sorted = values
    .filter((n) => Number.isFinite(n) && n >= 0)
    .sort((a, b) => a - b);
  if (!sorted.length) return null;
  const i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
}

export function liveAnalytics(history) {
  const primary = history.filter(
    (r) => !r.verify && r.workflow !== "liveBenchmark",
  );
  const benchmarks = history.filter(
    (r) => r.workflow === "liveBenchmark" && !r.verify,
  );
  const groups = new Map();
  for (const r of primary) {
    const key = r.workflow + "-" + r.version;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return {
    primary: primary.length,
    passed: primary.filter((r) => r.passed).length,
    blocked: primary.filter((r) => r.status === "Blocked").length,
    review: primary.filter((r) => r.status === "Needs review").length,
    replays: history.filter((r) => r.verify).length,
    rows: [...groups.values()].map((runs) => ({
      title: runs[0].title,
      version: runs[0].version,
      latest: runs[0].id,
      passed: runs.filter((r) => r.passed).length,
      runs: runs.length,
      medianMs: median(runs.filter((r) => r.passed).map((r) => r.durationMs)),
      status: runs[0].status,
    })),
    benchmarks: benchmarks.map((r) => ({
      id: r.id,
      date: r.date,
      status: r.status,
      version: r.version,
      samples: r.samples,
      medianMs: r.passed && r.samples.length === 3 ? median(r.samples) : null,
    })),
  };
}

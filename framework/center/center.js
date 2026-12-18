const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const link = (id) => "/reports/" + id + "/index.html";
const tasks = {
  discover: [
    "Discover banking workflows",
    9,
    "Start live discovery",
    "One customer and four draft checks. No payment, loan or request is submitted.",
  ],
  analytics: ["Analytics", 0, "", ""],
  liveBenchmark: [
    "Benchmark",
    3,
    "Run live benchmark",
    "Measure login and readiness in three fresh browsers.",
  ],
  visual: [
    "Visual testing",
    4,
    "Check live layouts",
    "Capture four signed-out views. No account is created.",
  ],
  investigate: [
    "Investigate",
    0,
    "Open saved report",
    "Review saved live evidence.",
  ],
  liveVerify: [
    "Verify",
    0,
    "Replay finding",
    "Choose a supported live finding.",
  ],
  liveExplore: [
    "Explore live transfers",
    9,
    "Start live exploration",
    "Three Codex decisions. Creates one customer without confirming a transfer.",
  ],
  regression: [
    "Live bank regression",
    13,
    "Run live regression",
    "Creates a customer and payee. Checks real browser responses without saving private data.",
  ],
  bank: [
    "Sandbox Bank connection",
    2,
    "Check bank connection",
    "Read-only. No account or transfer will be created.",
  ],
  session: [
    "Customer session",
    5,
    "Create customer and test session",
    "Creates one disposable customer. The account remains after logout.",
  ],
  transfer: [
    "Own-account transfer",
    9,
    "Create customer and transfer $1",
    "Creates one disposable customer and moves $1 in sandbox funds. No automatic retry.",
  ],
};
let data,
  key,
  mode = "bank",
  sending = false,
  notice = "",
  preview = true;
const extra = [
  "analytics",
  "liveBenchmark",
  "visual",
  "investigate",
  "liveVerify",
];
for (const id of extra) $(id).onclick = () => choose(id);
$("finding").onchange = $("saved").onchange = () => render();
function options(id, rows, empty) {
  const el = $(id),
    old = el.value;
  const signature = JSON.stringify(rows);
  if (el.dataset.rows === signature) return;
  el.dataset.rows = signature;
  el.replaceChildren(
    ...(rows.length ? rows : [["", empty]]).map(
      ([value, label]) => new Option(label, value),
    ),
  );
  if (rows.some(([v]) => v === old)) el.value = old;
}
function analytics() {
  const a = data.analytics;
  const time = (ms) =>
    ms == null ? "Unavailable" : (ms / 1000).toFixed(2) + " s";
  const show = (id, html) => {
    if ($(id).innerHTML !== html) $(id).innerHTML = html;
  };
  show(
    "metrics",
    [
      [a.primary, "Live runs"],
      [a.passed, "Passed"],
      [a.blocked, "Blocked"],
      [a.review, "Need review"],
      [a.replays, "Replays"],
      [a.benchmarks.length, "Benchmarks"],
    ]
      .map(
        ([n, label]) =>
          "<div><strong>" + n + "</strong><small>" + label + "</small></div>",
      )
      .join(""),
  );
  show(
    "timings",
    a.rows
      .map(
        (r) =>
          '<a class="metricRow" href="' +
          link(r.latest) +
          '"><b>' +
          esc(r.title) +
          "<small>Vibium " +
          esc(r.version) +
          "</small></b><span>" +
          r.passed +
          " of " +
          r.runs +
          ' passed<progress max="' +
          r.runs +
          '" value="' +
          r.passed +
          '"></progress></span><span>Median ' +
          time(r.medianMs) +
          "<small>Latest: " +
          esc(r.status) +
          "</small></span></a>",
      )
      .join("") || "<p>No live workflows recorded yet.</p>",
  );
  show(
    "rounds",
    a.benchmarks
      .map(
        (r) =>
          '<a href="' +
          link(r.id) +
          '"><b>' +
          esc(r.status) +
          " / " +
          new Date(r.date).toLocaleString() +
          "</b><small>Vibium " +
          esc(r.version) +
          " / Median " +
          time(r.medianMs) +
          "</small><small>Successful samples: " +
          (r.samples.map(time).join(", ") || "None") +
          "</small></a>",
      )
      .join("") || "<p>No live benchmark yet.</p>",
  );
}
function review() {
  analytics();
  const { history, lifecycle } = data;
  options(
    "saved",
    history.map((r) => [
      r.id,
      r.status + " / " + r.title + " / " + new Date(r.date).toLocaleString(),
    ]),
    "No live runs",
  );
  const saved = history.find((r) => r.id === $("saved").value);
  $("diagnosis").innerHTML = !saved
    ? ""
    : "<h3>" +
      esc(saved.status) +
      "</h3>" +
      (saved.observations
        .map(
          (c) =>
            "<p><b>" +
            esc(c.name) +
            "</b></p><p>Expected " +
            esc(c.expected) +
            "</p><p>" +
            esc(c.actual) +
            "</p>",
        )
        .join("") || "<p>No issues recorded in the saved checks.</p>") +
      (saved.issues
        ? "<small>Incomplete evidence. Review the last successful check before repeating any write.</small>"
        : "") +
      '<p><a href="' +
      link(saved.id) +
      '">Open original report</a></p>';
  options(
    "finding",
    lifecycle
      .filter((b) => b.replay)
      .map((b) => [b.id, b.id + " / " + b.title]),
    "No eligible live findings",
  );
  const selected = lifecycle.find((b) => b.id === $("finding").value);
  $("replayInfo").textContent = selected
    ? selected.candidate
    : "No eligible finding to replay. Blocked checks are not bank defects.";
  const html =
    lifecycle
      .map(
        (b) =>
          "<article><div><b>" +
          esc(b.status) +
          " / " +
          esc(b.title) +
          "</b><p>" +
          esc(b.impact) +
          "</p><p>" +
          esc(b.candidate) +
          '</p><a href="' +
          link(b.run) +
          '">Finding evidence</a>' +
          (b.lastReplay
            ? ' | <a href="' + link(b.lastReplay) + '">Replay evidence</a>'
            : "") +
          "</div></article>",
      )
      .join("") || "<p>No suspected defects in retained live reports.</p>";
  if ($("liveBugs").innerHTML !== html) $("liveBugs").innerHTML = html;
  return selected;
}
$("single").onclick = () => choose("bank");
const exploreMode = () =>
  $("exploreGoal").value === "discover" ? "discover" : "liveExplore";
$("explore").onclick = () => choose(exploreMode());
$("suite").onclick = () => choose("regression");
$("exploreGoal").onchange = () => choose(exploreMode());
$("bankTask").onchange = () => choose($("bankTask").value);
function choose(next) {
  if (sending || data?.busy || !data) return;
  mode = next;
  preview = true;
  notice = "";
  render();
}
function render() {
  const { job, busy, history } = data;
  if (job && job.key !== key) {
    key = job.key;
    if (busy || !preview) {
      mode = job.id;
      if (job.selection?.goal) $("exploreGoal").value = job.selection.goal;
      preview = false;
    }
  }
  const current = preview ? null : job;
  const [title, total, action, hint] = tasks[mode];
  const selected = review();
  const special = extra.includes(mode);
  for (const id of extra) {
    $(id).disabled = busy || sending;
    $(id).setAttribute("aria-pressed", String(mode === id));
    $(id + "Info").hidden = mode !== id;
  }
  $("saved").disabled = busy || sending || !history.length;
  $("finding").disabled = busy || sending || !selected;
  const suite = mode === "regression";
  const exploring = mode === "liveExplore" || mode === "discover";
  $("discoverySteps").hidden = mode !== "discover";
  $("draftSteps").hidden = mode === "discover";
  $("explore").disabled = $("exploreGoal").disabled = busy || sending;
  $("explore").setAttribute("aria-pressed", String(exploring));
  $("exploreInfo").hidden = !exploring;
  $("single").disabled = $("suite").disabled = busy || sending;
  $("single").setAttribute(
    "aria-pressed",
    String(!suite && !exploring && !special),
  );
  $("suite").setAttribute("aria-pressed", String(suite));
  $("bank").hidden = suite || exploring || special;
  $("suiteInfo").hidden = !suite;
  $("panelTitle").textContent = exploring
    ? "Explore"
    : suite
      ? "Test suites"
      : "Live bank";
  if (special) $("panelTitle").textContent = title;
  else if (!suite && !exploring) $("bankTask").value = mode;
  $("bankTask").disabled = busy || sending;
  $("connectionInfo").hidden = mode !== "bank";
  $("sessionInfo").hidden = mode !== "session";
  $("transferInfo").hidden = mode !== "transfer";
  $("alert").textContent = notice;
  $("title").textContent = title;
  $("state").textContent = current?.state || "Ready";
  $("hint").textContent =
    current?.error ||
    (busy && current?.warming
      ? "Waiting for the bank login page. Render may take up to five minutes."
      : current?.state === "Stopped"
        ? "Interrupted. Review any saved evidence before starting again."
        : current?.result
          ? current.result.issues || current.result.findings
            ? "Review the report before another run."
            : "Checks complete. Open the report for evidence."
          : hint);
  const checks = current?.checks || [];
  $("count").textContent =
    checks.length + " checks recorded / " + total + " planned";
  $("progress").max = total;
  $("progress").value = checks.length;
  const elapsed = current
    ? Math.floor(((current.finished || Date.now()) - current.started) / 1000)
    : 0;
  $("time").textContent = [Math.floor(elapsed / 60), elapsed % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  $("action").disabled = sending || current?.state === "Stopping";
  if (!busy && mode === "liveVerify" && !selected) $("action").disabled = true;
  $("monitor").hidden = $("activity").hidden = [
    "investigate",
    "analytics",
  ].includes(mode);
  $("count").hidden =
    $("progress").hidden =
    $("time").hidden =
      mode === "liveVerify";
  $("action").textContent = busy ? "Stop run" : action;
  $("action").classList.toggle("stop", busy);
  $("report").hidden = !current?.result;
  if (current?.result) $("report").href = link(current.result.id);
  else $("report").removeAttribute("href");
  $("summary").textContent = current?.result
    ? current.result.findings + " findings"
    : "";
  const kinds = {
    clean: "Passed",
    confirmed: "Planted",
    suspected: "Suspected",
    issue: "Review",
  };
  const feed =
    checks
      .slice()
      .reverse()
      .map(
        (c) =>
          '<div class="check"><span>' +
          esc(c.name) +
          "</span><em>" +
          esc(kinds[c.kind] || "Review") +
          "</em></div>",
      )
      .join("") ||
    "<p>" +
      (current?.result?.review
        ? esc(current.result.status)
        : busy
          ? "Waiting for the first check…"
          : current
            ? "No checks recorded."
            : "Results will appear here as checks finish.") +
      "</p>";
  if ($("checks").innerHTML !== feed) $("checks").innerHTML = feed;
  const { bank, rows } = data.coverage;
  $("inventory").textContent =
    bank.status === "Loaded"
      ? bank.total +
        " bank tests listed on " +
        bank.date +
        " / " +
        bank.counts.unmapped +
        " unmapped."
      : (bank.status === "Missing"
          ? "No bank test inventory supplied."
          : "Invalid bank test inventory.") + " Overlap is unknown.";
  if (bank.changes) {
    const c = bank.changes;
    $("inventory").textContent +=
      " Since " +
      c.from +
      ": " +
      c.added +
      " added, " +
      c.removed +
      " removed, " +
      c.remapped +
      " remapped, " +
      c.newUnmapped +
      " newly unmapped.";
  } else if (bank.comparison === "Invalid")
    $("inventory").textContent +=
      " Previous inventory is invalid or not older.";
  const cards = rows
    .map((r) => {
      const title = r.latest
        ? '<a href="' + link(r.latest) + '">' + esc(r.title) + "</a>"
        : esc(r.title);
      return (
        "<article><b>" +
        title +
        "</b><small>" +
        esc(r.method) +
        "</small><p>" +
        r.passed +
        " of " +
        r.runs +
        " runs passed</p><small>Latest outcome: " +
        esc(r.status) +
        "</small><small>Bank tests mapped: " +
        (r.mapped ?? "Unknown") +
        "</small></article>"
      );
    })
    .join("");
  if ($("workflowRows").innerHTML !== cards)
    $("workflowRows").innerHTML = cards;
  const content =
    history
      .map(
        (r) =>
          '<a class="run" href="' +
          link(r.id) +
          '"><b>' +
          esc(r.title) +
          "</b><small>" +
          new Date(r.date).toLocaleString() +
          "</small><span>" +
          r.total +
          (r.review ? " checks reviewed · " : " checks · ") +
          r.findings +
          " findings" +
          (r.planted ? " (" + r.planted + " planted)" : "") +
          "</span><em>" +
          esc(r.status) +
          "</em> ↗</a>",
      )
      .join("") || "<p>No completed runs yet.</p>";
  if ($("history").innerHTML !== content) $("history").innerHTML = content;
}
async function refresh() {
  try {
    const response = await fetch("/state");
    if (!response.ok) throw Error();
    data = await response.json();
    $("storage").textContent =
      (data.storage.bytes / 1048576).toFixed(2) +
      " MiB · " +
      data.storage.files +
      " files";
    $("cleanup").disabled = data.busy || sending;
    $("connection").textContent = "●  Local server";
    $("alert").textContent = "";
    render();
  } catch {
    $("connection").textContent = "Disconnected";
    $("alert").textContent =
      "Connection lost. Check that npm run center is running.";
    $("action").disabled = true;
  }
}
$("action").onclick = async () => {
  if (sending) return;
  notice = "";
  sending = true;
  $("action").disabled = true;
  try {
    const mission = !data.busy;
    const r = await fetch(data.busy ? "/stop/" + key : "/mission", {
      body: mission
        ? JSON.stringify(
            mode === "liveVerify"
              ? {
                  mode,
                  bug: $("finding").value,
                  run: data.lifecycle.find((b) => b.id === $("finding").value)
                    ?.run,
                }
              : mode === "liveExplore" || mode === "discover"
                ? { mode: "liveExplore", goal: $("exploreGoal").value }
                : { mode },
          )
        : undefined,
      method: "POST",
      headers: { "X-Vibium": "center" },
    });
    if (r.ok) preview = false;
    if (!r.ok) {
      notice =
        r.status === 400
          ? await r.text()
          : "Could not start this task. Check the active run.";
      return;
    }
  } catch {
    notice = "Request failed. Check the current run before retrying.";
  } finally {
    sending = false;
    await refresh();
  }
};
$("cleanup").onclick = async () => {
  if (
    sending ||
    data.busy ||
    !confirm(
      "Permanently clear expired reports? Consolidated statistics, recent failures and protected evidence will stay.",
    )
  )
    return;
  sending = true;
  $("cleanup").disabled = true;
  const before = data.storage;
  try {
    const response = await fetch("/cleanup", {
      method: "POST",
      headers: { "X-Vibium": "center" },
    });
    if (!response.ok) throw Error();
    const after = await response.json();
    $("cleanResult").textContent =
      "Cleanup complete · " +
      Math.max(0, before.files - after.files) +
      " files removed.";
  } catch {
    $("cleanResult").textContent =
      "Cleanup unavailable. Check for an active run and retry.";
  } finally {
    sending = false;
    await refresh();
  }
};
async function poll() {
  if (!sending) await refresh();
  setTimeout(poll, data?.busy ? 350 : 1500);
}
poll();

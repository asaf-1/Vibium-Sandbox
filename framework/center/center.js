const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
let data,
  selected = "clean",
  key,
  preview = true,
  sending = false;
const link = (id) => "/reports/" + id + "/index.html";
const demos = ["demo", "regression"];
let mode = "suite",
  notice = "";
const labels = {
  suite: "Test suites",
  exploration: "Explore a workflow",
  verify: "Verify a defect",
  investigate: "Investigate a run",
};
const hints = {
  exploration:
    "Uses your signed-in Codex allowance and the private QA kit. The browser stays on local simulations.",
  verify: "No model calls. A planted example cannot establish a verified fix.",
  investigate:
    "Offline review of saved evidence. The report suggests what to check next.",
};
function options(el, rows, empty, initial) {
  const signature = JSON.stringify(rows);
  if (el.dataset.signature !== signature) {
    const previous = el.value;
    el.dataset.signature = signature;
    el.replaceChildren(
      ...(rows.length ? rows : [["", empty]]).map(
        ([value, label]) => new Option(label, value),
      ),
    );
    if (rows.some(([v]) => v === previous)) el.value = previous;
  }
  if (initial) el.value = initial;
}
function configure(choice) {
  const { choices, busy } = data;
  for (const btn of $("modes").children) {
    btn.disabled = busy || sending;
    btn.setAttribute("aria-pressed", String(btn.dataset.mode === mode));
  }
  $("panelTitle").textContent = labels[mode];
  $("suites").hidden = mode !== "suite";
  for (const el of document.querySelectorAll(".mission")) {
    el.hidden = el.id !== mode;
    for (const c of el.querySelectorAll("textarea,select,button"))
      c.disabled = busy || sending;
  }
  if (mode === "verify") {
    options(
      $("bug"),
      choices.bugs.map((b) => [
        b.run + "/" + b.id,
        b.id + " · " + new Date(b.date).toLocaleString() + " · " + b.title,
      ]),
      "No mission findings yet",
      choice?.bug ? choice.run + "/" + choice.bug : null,
    );
    const item = choices.bugs.find(
      (b) => b.run + "/" + b.id === $("bug").value,
    );
    $("symptom").textContent =
      item?.title || "Run an Explore mission first to record a finding.";
    $("originalBug").hidden = !item;
    if (item) $("originalBug").href = link(item.run);
    return !!item;
  }
  if (mode === "investigate") {
    if (choice) $("source").value = choice.file ? "file" : "run";
    const local = $("source").value === "run";
    $("runLabel").textContent = local ? "Saved run" : "JSON file";
    options(
      $("run"),
      local
        ? choices.runs.map((r) => [
            r.id,
            r.status +
              " · " +
              r.title +
              " · " +
              new Date(r.date).toLocaleString(),
          ])
        : choices.imports.map((f) => [f, f]),
      "No reports available",
      choice?.file || choice?.run,
    );
    $("detail").textContent = local
      ? $("run").value || "Run a suite first."
      : "Place sanitized JSON exports in artifacts/imports. No attachment files are opened.";
    $("originalRun").hidden = !local || !$("run").value;
    if (local) $("originalRun").href = link($("run").value);
    return !!$("run").value;
  }
  return mode === "suite" || !!$("missionText").value.trim();
}
function request() {
  if (mode === "exploration")
    return { mode, text: $("missionText").value.trim() };
  if (mode === "verify") {
    const [run, bug] = $("bug").value.split("/");
    return { mode, run, bug };
  }
  return { mode, [$("source").value]: $("run").value };
}
function change() {
  preview = true;
  notice = "";
  if (data) render();
}
$("modes").onclick = (e) => {
  if (e.target.dataset.mode) {
    mode = e.target.dataset.mode;
    change();
  }
};
$("examples").onclick = (e) => {
  if (e.target.tagName === "BUTTON") {
    $("missionText").value = e.target.textContent;
    change();
  }
};
for (const id of ["source", "run", "bug"]) $(id).onchange = change;
$("missionText").oninput = change;
function render() {
  const { job, suites, busy, history } = data;
  if (!job && key) {
    key = null;
    preview = true;
  }
  const fresh = job && job.key !== key;
  if (fresh) {
    key = job.key;
    mode = job.selection ? job.id : "suite";
    if (mode === "suite") selected = job.id;
    preview = false;
  }
  const current = preview ? null : job;
  const ready = configure(fresh ? job.selection : null);
  $("alert").textContent = notice;
  const [id, name, , total] =
    mode === "suite"
      ? suites.find((s) => s[0] === selected)
      : [
          mode,
          current?.name || labels[mode],
          null,
          current?.total || (mode === "verify" ? 2 : 1),
        ];
  if (!$("suites").childElementCount) {
    $("suites").innerHTML = suites
      .map(
        ([id, name, description, n]) =>
          '<label><input type="radio" name="suite" value="' +
          id +
          '"><span><b>' +
          name +
          "</b><small>" +
          description +
          "</small></span><em>" +
          n +
          " cases</em></label>",
      )
      .join("");
  }
  for (const input of $("suites").elements) {
    input.checked = input.value === selected;
    input.disabled = busy || sending;
  }
  $("title").textContent = name;
  $("state").textContent = current?.state || "Ready";
  $("hint").textContent =
    current?.error ||
    current?.result?.review ||
    current?.result?.verdict ||
    (current?.state !== "Stopped" && hints[mode]) ||
    (current?.state === "Stopped"
      ? "The run was interrupted. Only completed runs have full reports."
      : demos.includes(id)
        ? "Includes planted defects. A failed exit is expected when they are detected."
        : id === "explore"
          ? "Uses Codex CLI and may take several minutes. Replays appear in the full report."
          : id === "visual"
            ? "Checks desktop and mobile layouts. Review candidate references separately."
            : "Checks healthy scenarios in headless Chrome using Vibium.");
  const checks = current?.checks || [];
  $("count").textContent =
    mode === "investigate"
      ? current?.result
        ? current.result.total + " checks reviewed"
        : "Evidence review"
      : mode === "exploration" && !current
        ? "Two cases per workflow"
        : checks.length + " checks recorded · " + total + " planned cases";
  $("progress").max = total;
  $("progress").value = current?.result
    ? total
    : Math.min(total, checks.length);
  const elapsed = current
    ? Math.floor(((current.finished || Date.now()) - current.started) / 1000)
    : 0;
  $("time").textContent = [Math.floor(elapsed / 60), elapsed % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  $("action").disabled =
    (!busy && !ready) || sending || current?.state === "Stopping";
  $("action").textContent = busy
    ? "■   Stop run"
    : mode !== "suite"
      ? {
          exploration: "▶   Start exploration",
          verify: "▶   Verify defect",
          investigate: "▶   Investigate run",
        }[mode]
      : current
        ? "▶   Run again"
        : "▶   Run tests";
  $("action").classList.toggle("stop", busy);
  $("report").hidden = !current?.result;
  if (current?.result) $("report").href = link(current.result.id);
  else $("report").removeAttribute("href");
  $("summary").textContent =
    mode !== "suite" && mode !== "exploration"
      ? ""
      : current?.result
        ? current.result.findings +
          " findings · " +
          current.result.issues +
          " review items"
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
$("suites").onchange = (e) => {
  selected = e.target.value;
  change();
};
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
    const mission = !data.busy && mode !== "suite";
    const r = await fetch(
      data.busy ? "/stop/" + key : mission ? "/mission" : "/start/" + selected,
      {
        body: mission ? JSON.stringify(request()) : undefined,
        method: "POST",
        headers: { "X-Vibium": "center" },
      },
    );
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

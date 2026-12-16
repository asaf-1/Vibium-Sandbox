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
function render() {
  const { job, suites, busy, history } = data;
  if (!job && key) {
    key = null;
    preview = true;
  }
  if (job && job.key !== key) {
    key = job.key;
    selected = job.id;
    preview = false;
  }
  const current = preview ? null : job;
  const [id, name, desc, total] = suites.find((s) => s[0] === selected);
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
    checks.length + " checks recorded · " + total + " planned cases";
  $("progress").max = total;
  $("progress").value = Math.min(total, checks.length);
  const elapsed = current
    ? Math.floor(((current.finished || Date.now()) - current.started) / 1000)
    : 0;
  $("time").textContent = [Math.floor(elapsed / 60), elapsed % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  $("action").disabled = sending || current?.state === "Stopping";
  $("action").textContent = busy
    ? "■   Stop run"
    : current
      ? "▶   Run again"
      : "▶   Run tests";
  $("action").classList.toggle("stop", busy);
  $("report").hidden = !current?.result;
  if (current?.result) $("report").href = link(current.result.id);
  else $("report").removeAttribute("href");
  $("summary").textContent = current?.result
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
      (busy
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
          " checks · " +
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
  preview = true;
  render();
};
async function refresh() {
  try {
    const response = await fetch("/state");
    if (!response.ok) throw Error();
    data = await response.json();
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
  sending = true;
  $("action").disabled = true;
  try {
    const r = await fetch(data.busy ? "/stop/" + key : "/start/" + selected, {
      method: "POST",
      headers: { "X-Vibium": "center" },
    });
    if (!r.ok) throw Error();
  } catch {
    $("alert").textContent =
      "Request failed. Check the current run before retrying.";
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

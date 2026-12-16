import { metrics, timeline } from "./analytics.mjs";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

function app(runs, metrics) {
  const el = (id) => document.getElementById(id);
  const esc = (v) =>
    String(v)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const pct = (n) => (n == null ? "—" : n + "%");
  const fields = {
    type: "Test type",
    group: "Scenario",
    feature: "Feature",
    screen: "Viewport",
    status: "Status",
  };
  let focus = "";
  const status = (x) => x.state || (x.repeat ? "Repeated in run" : x.outcome);
  const value = (x, k) => (k === "status" ? status(x) : x[k]);
  const all = runs.flatMap((r) => r.rows);
  for (const [k, label] of Object.entries(fields)) {
    const options = [...new Set(all.map((x) => value(x, k)))].sort();
    el("filters").insertAdjacentHTML(
      "beforeend",
      "<label>" +
        label +
        '<select id="' +
        k +
        '"><option value="">All</option>' +
        options.map((x) => "<option>" + esc(x) + "</option>").join("") +
        "</select></label>",
    );
  }
  const date = (d) => new Date(d).toISOString().slice(0, 10);
  function draw() {
    const days = Number(el("period").value);
    const from =
      el("from").value ||
      (days ? date(Date.now() - (days - 1) * 86400000) : "");
    const until = el("until").value || "9999";
    const list = runs
      .filter(
        (r) => r.date.slice(0, 10) >= from && r.date.slice(0, 10) <= until,
      )
      .map((r) => ({
        ...r,
        rows: r.rows.filter(
          (x) =>
            (!focus || x.key === focus) &&
            Object.keys(fields).every(
              (k) => !el(k).value || value(x, k) === el(k).value,
            ),
        ),
      }))
      .filter((r) => r.rows.length);
    const rows = list.flatMap((r) => r.rows),
      m = metrics(rows);
    const avg = list.length
      ? (list.reduce((s, r) => s + r.seconds, 0) / list.length).toFixed(1) + "s"
      : "—";
    el("summary").textContent =
      (focus ? "Scenario " + focus + " · " : "") +
      list.length +
      " executions  /  " +
      rows.length +
      " checks  /  " +
      m.review +
      " review items";
    el("cards").innerHTML = [
      ["Check pass rate", pct(m.pass)],
      ["New findings", m.new],
      ["Recurring", m.recurring],
      ["Verified fixes", m.fixed],
      ["False alarm rate", pct(m.falseRate)],
      ["Mean run time", avg],
      ["Visual findings", m.visual],
      ["Seed detection", pct(m.detection)],
    ]
      .map(([k, v]) => "<article>" + k + "<strong>" + v + "</strong></article>")
      .join("");
    el("counts").textContent =
      m.unexpected +
      " unexpected findings  ·  " +
      m.planted +
      " planted findings";
    const points = list.map((r) => {
      const t = metrics(r.rows);
      return { ...r, pass: t.pass, bugs: t.new + t.recurring };
    });
    el("charts").innerHTML = points.length
      ? [
          ["pass", "Pass rate", "%"],
          ["bugs", "Findings", ""],
          ["seconds", "Run time", "s"],
        ]
          .map(([k, title, unit]) => {
            const max =
              k === "pass" ? 100 : Math.max(1, ...points.map((p) => p[k]));
            return (
              "<article><h3>" +
              title +
              '</h3><div class="plot' +
              (points.length > 6 ? " dense" : "") +
              '">' +
              points
                .map((p) => {
                  const n = p[k],
                    label = n == null ? "—" : Number(n.toFixed(1)) + unit;
                  return (
                    '<a title="' +
                    esc(p.date + " " + p.title + " · " + label) +
                    '" href="#run-' +
                    p.id +
                    '"><small>' +
                    label +
                    '</small><i style="height:' +
                    (n == null ? 0 : Math.max(2, (85 * n) / max)) +
                    'px"></i></a>'
                  );
                })
                .join("") +
              "</div><small>Latest · " +
              (points.at(-1)[k] == null
                ? "—"
                : Number(points.at(-1)[k].toFixed(1)) + unit) +
              "</small></article>"
            );
          })
          .join("")
      : "<p>No checks match these filters.</p>";
    el("compare").innerHTML = ["Scripted", "Autonomous", "Visual"]
      .map((t) => {
        const subset = rows.filter((x) => x.type === t),
          s = metrics(subset);
        return (
          "<article><h3>" +
          t +
          "</h3>" +
          subset.length +
          " checks · " +
          pct(s.pass) +
          " pass<br>" +
          pct(s.detection) +
          " detection · " +
          pct(s.falseRate) +
          " false alarms</article>"
        );
      })
      .join("");
    const ranked = new Map();
    for (const r of list)
      for (const x of r.rows)
        if (x.bug) {
          const key = x.group + " · " + x.scenario;
          if (!ranked.has(key)) ranked.set(key, new Set());
          ranked.get(key).add(r.id);
        }
    el("rank").innerHTML =
      [...ranked]
        .sort((a, b) => b[1].size - a[1].size)
        .slice(0, 5)
        .map(([s, ids]) => "<li>" + esc(s) + " <b>× " + ids.size + "</b></li>")
        .join("") || "No failing scenarios";
    el("runs").innerHTML = list
      .reverse()
      .map(
        (r) =>
          '<article id="run-' +
          r.id +
          '"><h3><a href="' +
          r.id +
          '/index.html">' +
          esc(r.title) +
          " ↗</a> <small>" +
          esc(r.date.slice(0, 19).replace("T", " ")) +
          " UTC · " +
          r.seconds.toFixed(1) +
          "s</small></h3>" +
          r.rows
            .map(
              (x) =>
                '<div class="line"><span>' +
                esc(x.name) +
                "<small>" +
                esc([x.group, x.type, x.feature, x.screen].join(" · ")) +
                "</small></span><b>" +
                esc(status(x)) +
                (x.bug || x.verified
                  ? '<button data-key="' +
                    x.key +
                    '">Trace ' +
                    x.key +
                    "</button>"
                  : "") +
                "</b><span>" +
                (x.bug
                  ? '<a href="' +
                    r.id +
                    "/defects/" +
                    x.bug +
                    '.md">Defect report</a> '
                  : "") +
                (x.evidence
                  ? '<a href="' + r.id + "/" + x.evidence + '">Evidence</a>'
                  : "") +
                "</span></div>",
            )
            .join("") +
          "</article>",
      )
      .join("");
  }
  el("charts").onmouseover = el("charts").onfocusin = (e) => {
    const link = e.target.closest("a");
    if (link)
      link.parentElement.nextElementSibling.textContent = link.title.replace(
        /T(\d\d:\d\d).*?Z/,
        " $1 UTC",
      );
  };
  el("filters").onchange = (e) => {
    if (e.target.id === "period") el("from").value = el("until").value = "";
    if (e.target.type === "date") el("period").value = "";
    draw();
  };
  el("runs").onclick = (e) => {
    if (e.target.dataset.key) {
      focus = e.target.dataset.key;
      el("filters").reset();
      draw();
      el("runs").scrollIntoView();
    }
  };
  el("reset").onclick = () => {
    focus = "";
    el("filters").reset();
    draw();
  };
  draw();
}

export function renderAnalytics(history, parent) {
  const runs = timeline(history, parent);
  const code = (
    "(" +
    app.toString() +
    ")(" +
    JSON.stringify(runs).replaceAll("<", "\\u003c") +
    "," +
    metrics.toString() +
    ")"
  ).replaceAll("\r\n", "\n");
  const hash = createHash("sha256").update(code).digest("base64");
  const css = readFileSync(new URL("./analytics.css", import.meta.url), "utf8");
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'sha256-' +
    hash +
    "'; base-uri 'none'\"><title>Quality analytics · Vibium Sandbox</title><style>" +
    css +
    "</style><body>" +
    '<header><a href="history.html">Run history ↗</a>VIBIUM SANDBOX / QA</header><main><h1>Quality analytics</h1><p id="summary" aria-live="polite"></p>' +
    '<form id="filters"><label>Period<select id="period"><option value="">All dates</option><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option></select></label><label>From UTC<input type="date" id="from"></label><label>Through UTC<input type="date" id="until"></label></form><button id="reset">Reset filters</button>' +
    '<section id="cards"></section><p id="counts"></p><details><summary>How to read these numbers</summary>Pass rate covers unseeded passes and suspected failures. Review items and planted cases are excluded. Detection and false alarm rates use scored faulty and clean trials respectively. A dash means no eligible checks. Findings count once per scenario per execution. Recurring includes reopened findings. Replays support the original observation. Filters retain full run times and historical status. Only completed structured reports are included. ' +
    (history.length - runs.length) +
    " investigations, evidence reviews, verification runs or runner smoke fixtures excluded.</details>" +
    '<h2>Execution trends</h2><p>Oldest to newest · Select a bar to inspect the execution.</p><section id="charts"></section><h2>Test comparison</h2><section id="compare"></section><h2>Most frequent failures by execution</h2><article><ol id="rank"></ol></article><h2>Execution details</h2><div id="runs"></div></main><script>' +
    code +
    "</script></body></html>"
  );
}

// Self-contained pages also work directly from disk. Escape all application text.
export const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export function page(title, body) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self'"><title>${esc(title)} · Vibium QA</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f6fa;color:#1a2940;font:16px/1.55 system-ui,sans-serif}main{max-width:1080px;margin:auto;padding:32px 5% 80px}nav,header,.row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}nav{border-bottom:1px solid #cfd8e3;padding-bottom:18px}b.brand{letter-spacing:.16em;font-size:13px}b.brand::before{content:"";display:inline-block;width:12px;height:12px;border:4px solid #09796e;border-radius:50%;vertical-align:middle;margin-right:10px}a{color:#00695f;text-underline-offset:4px}header{margin-top:32px}h1{font-size:clamp(26px,4vw,40px);letter-spacing:-.04em;margin:0}h2{font-size:21px;margin:30px 0 12px}h3{font-size:21px;margin:12px 0}small,.sub{color:#52657a;font-size:14px}.sub{margin:6px 0 20px}section,article,details{background:white;border:1px solid #d9e0ea;border-radius:14px;margin:12px 0;padding:20px}section,.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:16px}strong{font-size:29px;display:block;font-variant-numeric:tabular-nums}.badge{font-size:13px;font-weight:650;color:#086657;background:#dcf5ed;padding:5px 11px;border-radius:20px}.issue,.suspected,.Failed{background:#fff0cf;color:#805103}.confirmed,.missed{background:#ffe5e0;color:#9d3123}.pair div{background:#f2f6fa;padding:16px;border-radius:10px}.pair b{display:block;margin-bottom:5px}.pair div+div{background:#fff3f0}summary{cursor:pointer;font-weight:650}li{margin-bottom:6px}article,details{overflow-wrap:anywhere}.entry{border-top:1px solid #e1e5ed;padding:12px 0;margin-top:8px}.entry p{margin:4px 0}code{font-size:13px}footer{margin-top:30px;color:#52657a}a:focus-visible,summary:focus-visible{outline:3px solid #078570}
.shots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:12px 0}
.shots img{display:block;width:100%;height:auto;border:1px solid #ced9e5;border-radius:8px;margin:6px 0;background:white}
.shots a{font-size:14px;font-weight:600;text-decoration:none}.shots a:hover img{outline:2px solid #087c6a}
.shots.mobile{max-width:680px;margin:12px auto}.shots.mobile img{max-height:390px;object-fit:contain}
.proof{border-top:1px solid #d9e0ea;padding-top:12px;margin-top:16px}
@media(max-width:690px){.shots{grid-template-columns:1fr}.shots.mobile img{max-height:none}}
</style><main><nav><b class="brand">VIBIUM / QA</b>${body}</main></html>`;
}
// The three images are run-local copies, so old reports survive reference changes.
function visualPanel(c) {
  if (!c?.visual) return "";
  const v = c.visual;
  const links = [
    ["reference", v.approved ? "Approved" : "Candidate"],
    ["current", "Current"],
    ["diff", "Difference"],
  ]
    .map(([file, label]) => {
      const src = esc(v.folder + "/" + file + ".png");
      return `<a href="${src}">${label} ↗<img src="${src}" alt="${label} · ${esc(c.name)}"></a>`;
    })
    .join("");
  return `<div class="proof"><div class="row"><b>${esc(c.source)}</b><small>${v.count.toLocaleString("en-US")} changed pixels · ${((100 * v.count) / (v.width * v.height)).toFixed(2)}%</small></div><div class="shots ${esc(v.screen)}">${links}</div></div>`;
}
const badge = (v) =>
  `<span class="badge ${v === "Still reproducible" ? "confirmed" : ["Blocked", "Inconclusive"].includes(v) ? "issue" : esc(v)}">${esc(v)}</span>`;
const links = (c) =>
  (c.before ? '<a href="' + esc(c.before) + '">Before</a> · ' : "") +
  (c.receipt ? '<a href="' + esc(c.receipt) + '">Receipt</a> · ' : "") +
  `<a href="${esc(c.evidence)}">Evidence</a>${c.picture ? ' · <a href="' + esc(c.picture) + '">' + (c.receipt ? "After reload" : "Screenshot") + "</a>" : ""}`;
export function renderDashboard(d) {
  if (d.verification) return verificationPanel(d);
  const issues = d.checks.filter((c) => c.kind === "issue");
  const metrics = [
    [d.checks.length, "Checks"],
    [d.findings.length, "Distinct findings"],
    [d.checks.filter((c) => c.kind === "clean").length, "Clean checks"],
    [issues.length, "Test issues"],
  ];
  return page(
    d.title,
    `<a href="../analytics.html">Analytics</a> · <a href="../history.html">Run history ↗</a></nav><header><h1>${esc(d.title)}</h1>${badge(d.status)}</header>
 <div class="sub">${esc(d.started)} · ${esc(d.environment)} · Vibium ${esc(d.version)} · Exit ${esc(d.exitCode)}</div>

 <section>${metrics.map(([n, l]) => `<div><strong>${n}</strong><small>${l}</small></div>`).join("")}</section>
 ${d.reference ? `<article><div class="row">${badge(d.reference.approved ? "Approved reference" : "Pending review")}<code>${esc(d.reference.id)}</code></div><p>Pink marks changed pixels. Open an image for a full-size view.</p></article>` : ""}
 <h2>Product findings</h2>
 ${
   d.findings
     .map(
       (
         f,
       ) => `<article><div class="row"><code>${f.id}</code>${badge(f.kind)}</div><h3>${esc(f.title)}</h3><p>${esc(f.impact)}</p>
 <div class="pair"><div><b>Expected</b>${esc(f.expected)}</div><div><b>Actual</b>${esc(f.actual)}</div></div>
 ${visualPanel(d.checks.find((c) => c.finding === f.id))}
 <h4>How to reproduce</h4><ol>${f.steps.map((s) => "<li>" + esc(s) + "</li>").join("")}</ol>
 <p>${esc(f.repeat)}</p><div class="row"><a href="defects/${f.id}.md">Open defect report</a><span>${links(d.checks.find((c) => c.finding === f.id && c.picture) ?? d.checks.find((c) => c.finding === f.id))}</span></div>
 ${f.regression ? `<div class="entry"><b>Regression test for review</b><p>${f.regression.verified ? "Caught the exact defect and passed on the clean page." : "Verification failed. Review the results."}</p><a href="regressions/${esc(f.regression.journey)}.ts.txt">Test source</a> · <a href="regressions/${esc(f.regression.journey)}.json">Verification results</a></div>` : ""}</article>`,
     )
     .join("") ||
   "<article>No product defects recorded." +
     (issues.length ? " Some checks need review." : "") +
     "</article>"
 }
 ${issues.length ? "<h2>Test issues</h2><article>" + issues.map((c) => "<p><b>" + esc(c.name) + "</b> · " + esc(c.actual) + " " + links(c) + "</p>").join("") + "</article>" : ""}
 ${
   d.reference
     ? `<details ${d.findings.length ? "" : "open"}><summary>Unchanged pages</summary>${d.checks
         .filter((c) => c.kind === "clean")
         .map(visualPanel)
         .join("")}</details>`
     : ""
 }
 <details><summary>All checks (${d.checks.length})</summary>${d.checks.map((c) => `<div class="entry"><div class="row"><b>${esc(c.name)}</b>${badge(c.kind)}</div><p>${esc(c.source)} · ${links(c)}</p></div>`).join("")}</details>
 <footer><a href="summary.md">Markdown summary</a> · <a href="summary.json">JSON</a> · ${esc(d.id)}</footer>`,
  );
}
export function renderHistory(runs, compact = []) {
  const stats = compact.length
    ? `<details><summary>Consolidated statistics · ${compact.length} runs without a dashboard</summary><p>Includes older test results and runs whose detailed evidence has expired.</p>${compact.map((r) => `<article><b>${esc(r.id)}</b> ${badge(r.status)}<p>${esc(r.started)} · ${esc(r.checks)} checks · ${esc(r.findings)} findings</p></article>`).join("")}</details>`
    : "";
  return page(
    "Run history",
    `<a href="analytics.html">Analytics ↗</a></nav><header><h1>Run history</h1><p>${runs.length + compact.length} recorded runs · ${runs.length} full dashboards</p></header>${stats}${runs.map((r) => `<article><div class="row"><a href="${esc(r.id)}/index.html"><b>${esc(r.title)}</b></a>${badge(r.status)}</div><p>${esc(r.started)} · ${esc(r.environment)}</p><small>${r.investigation ? esc(r.investigation.run) + " · " + esc(r.investigation.checkCount) + " checks reviewed" : r.checks.length + " checks · " + r.findings.length + " findings"}</small></article>`).join("")}`,
  );
}

function verificationPanel(d) {
  const v = d.verification;
  const original = v.run
    ? `<article><a href="../${esc(v.run)}/index.html">Original report · ${esc(v.bug)} ↗</a>
 <p>${v.seeded ? "Planted local defect" : "Unseeded local finding"} · ${esc(v.task)}</p>
 <div class="pair"><div><b>Expected at both checkpoints</b>${esc(v.expected)}</div>
 <div><b>Original submission</b>${esc(v.original)}<b>After reload</b>${esc(v.reload)}</div></div></article>`
    : "";
  return page(
    d.title,
    `<a href="../history.html">Run history ↗</a></nav>
 <header><h1>Bug verification</h1>${badge(v.status)}</header><p>${esc(v.reason)}</p>
 <section><div><strong>${v.matches} / ${v.valid}</strong>Matching / valid attempts</div><div><strong>${v.blocked}</strong>Blocked attempts</div></section>${original}
 ${d.checks.map((c) => `<article><h3>${esc(c.source)} · ${esc(c.name)}</h3><p>${esc(c.actual)}</p>${links(c)}</article>`).join("")}
 <footer><a href="summary.md">Markdown summary</a> · <a href="summary.json">JSON</a> · ${esc(d.id)}</footer>`,
  );
}

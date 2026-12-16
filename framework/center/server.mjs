import { lifecycle } from "../reporting/lifecycle.mjs";
import { coverage, testedFeatures } from "../bank/coverage.mjs";
import { dashboard, saveBenchmark } from "../benchmark-reports.mjs";
import { storage } from "../reporting/storage.mjs";
import { catalog, command, readRequest } from "./missions.mjs";
import { createServer } from "node:http";
import { fork, spawnSync } from "node:child_process";
import { readFileSync, realpathSync, existsSync, statSync } from "node:fs";
import { resolve, extname } from "node:path";
import { randomUUID } from "node:crypto";
import { rebuild, readHistory } from "../reporting/report.mjs";

const suites = [
  [
    "clean",
    "Clean controls",
    "Check payment dates and currency formatting.",
    4,
    "benchmark",
    "--scripted",
    "--clean",
  ],
  [
    "regression",
    "Regression tests",
    "Repeat clean and faulty payment and currency cases.",
    8,
    "benchmark",
    "--scripted",
  ],
  [
    "explore",
    "Codex exploration",
    "Explore transfers, payments and currency. Uses your Codex sign-in.",
    6,
    "explore",
  ],
  [
    "edges",
    "Adaptive input checks",
    "Try unusual amounts and dates. Replay unexpected results locally.",
    12,
    "edge-cases",
  ],
  [
    "visual",
    "Visual comparison",
    "Compare three pages on desktop and mobile.",
    6,
    "visual",
  ],
  [
    "demo",
    "Visual defect demo",
    "Check six controls and four deliberate layout faults.",
    10,
    "visual",
    "--demo",
  ],
];
const mime = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".png": "image/png",
  ".json": "application/json",
  ".md": "text/plain",
  ".txt": "text/plain",
};
const allowed =
  /^\/reports\/(?:(?:history|analytics)\.html|[\w-]+\/(?:index\.html|summary\.(?:json|md)|defects\/BUG-[A-F0-9]+\.md|regressions\/\w+\.(?:json|ts\.txt)|evidence\/(?:\d+-(?:before|receipt)\.png|\d+\.(?:json|png)|[\w-]+\/(?:reference|current|diff)\.png)))$/;
function readRun(id) {
  try {
    return JSON.parse(
      readFileSync(resolve("reports", id, "summary.json"), "utf8"),
    );
  } catch {
    return null;
  }
}
function short(r) {
  return {
    id: r.id,
    title: r.title,
    date: r.started,
    status: r.status,
    review: r.investigation?.reason,
    verdict: r.verification?.reason,
    bugs:
      r.title === "Codex mission exploration"
        ? r.findings
            .filter((f) => /^BUG-[A-F0-9]{10}$/.test(f.id))
            .map(({ id, title }) => ({ id, title }))
        : [],
    total: r.investigation?.checkCount ?? r.checks.length,
    findings: r.findings.length,
    planted: r.findings.filter((f) => f.kind === "confirmed").length,
    issues: r.checks.filter((c) => c.kind === "issue").length,
  };
}
export function center() {
  const initial = rebuild(resolve("reports"));
  let defects = lifecycle(initial),
    tested = testedFeatures(initial);
  let history = initial.map(short);
  let benchmarks = dashboard(history);
  let usage = storage();
  const revision = () =>
    statSync("reports/history.html", { throwIfNoEntry: false })?.mtimeMs;
  let updated = revision();
  function reload(clean = false) {
    const full = clean
      ? rebuild(resolve("reports"), true)
      : readHistory(resolve("reports"));
    defects = lifecycle(full);
    tested = testedFeatures(full);
    history = full.map(short);
    benchmarks = dashboard(history);
    usage = storage();
    updated = revision();
    if (job?.result && !history.some((r) => r.id === job.result.id)) job = null;
  }
  let job = null,
    child = null;
  function update() {
    if (!job?.run) return;
    const r = readRun(job.run);
    if (!r) return;
    job.checks = r.checks
      .filter((c) => !c.source.endsWith("independent browser replay"))
      .map((c) => ({ name: c.name, kind: c.kind }));
    if (r.finished && existsSync(resolve("reports", r.id, "index.html")))
      job.result = short(r);
  }
  function start([id, name, , total, script, ...args], selection) {
    job = {
      id,
      key: randomUUID(),
      name,
      total,
      selection,
      started: Date.now(),
      state: "Running",
      checks: [],
    };
    child = fork("scripts/" + script + ".mjs", args, {
      env: { ...process.env, VIBIUM_CENTER: "1" },
      detached: process.platform !== "win32",
      windowsHide: true,
      stdio: ["ignore", "ignore", "ignore", "ipc"],
    });
    child.on("message", (m) => {
      if (typeof m?.run === "string" && /^[\w-]+$/.test(m.run)) job.run = m.run;
    });
    child.on("error", () => {
      job.error = "Unable to launch the test process.";
    });
    child.once("close", (code) => {
      update();
      job.finished = Date.now();
      job.state =
        job.state === "Stopping" ? "Stopped" : job.result?.status || "Failed";
      job.exit = code;
      if (job.result) {
        try {
          reload();
          if (id === "benchmark" && job.state !== "Stopped") {
            const result = benchmarks.find((r) => r.id === job.run)?.result;
            if (!result) {
              job.state = "Incomplete";
              job.error = "No complete six-case round. Check the run report.";
            } else {
              job.state =
                code === 0 && result.runs[0].status === "Completed"
                  ? "Completed"
                  : "Needs review";
              try {
                saveBenchmark(result);
                usage = storage();
              } catch {
                job.error =
                  "Scores available. Could not save the benchmark export.";
              }
            }
          }
        } catch {
          job.error = "Report saved. Refresh to reload history.";
        }
      } else if (job.state !== "Stopped")
        job.error =
          "No complete report was produced. Check the browser installation and suite prerequisites.";
      child = null;
    });
  }
  function stop() {
    if (!child || job.state === "Stopping") return;
    const pid = child.pid;
    if (!pid) return;
    try {
      if (process.platform === "win32") {
        const kill = spawnSync(
          "taskkill.exe",
          ["/PID", String(pid), "/T", "/F"],
          { windowsHide: true },
        );
        if (kill.status !== 0) throw Error();
      } else process.kill(-pid, "SIGKILL");
      job.state = "Stopping";
    } catch {
      job.error = "Could not stop the process. Check its status and retry.";
    }
  }
  const server = createServer(async (req, res) => {
    const host = "127.0.0.1:" + server.address().port;
    const path = req.url;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Referrer-Policy", "no-referrer");
    const send = (status, data = "", type = "text/plain") => {
      res.writeHead(status, {
        "Content-Type": type + (type === "image/png" ? "" : "; charset=utf-8"),
      });
      res.end(data);
    };
    if (req.headers.host !== host) return send(403);
    try {
      if (req.method === "POST") {
        if (
          req.headers.origin !== "http://" + host ||
          req.headers["x-vibium"] !== "center"
        )
          return send(403);
        if (path === "/stop/" + job?.key && child) {
          stop();
          return send(202);
        }
        if (path === "/cleanup") {
          if (child) return send(409);
          reload(true);
          return send(200, JSON.stringify(usage), "application/json");
        }
        if (path === "/mission") {
          if (child) return send(409);
          let input, spec;
          try {
            input = await readRequest(req);
            spec = command(input, catalog(history));
          } catch (e) {
            return send(
              400,
              e instanceof SyntaxError || e instanceof TypeError
                ? "Invalid mission request."
                : e.message,
            );
          }
          if (child) return send(409);
          const [mode, , , , , a, b] = spec;
          start(
            spec,
            mode === "verify"
              ? { bug: a, run: b }
              : mode === "investigate"
                ? b
                  ? { file: b }
                  : { run: a }
                : {},
          );
          return send(202);
        }
        const suite = suites.find(([id]) => path === "/start/" + id);
        if (!suite) return send(404);
        if (child) return send(409);
        start(suite);
        return send(202);
      }
      if (req.method !== "GET") return send(405);
      if (path === "/state") {
        if (child) update();
        else if (revision() !== updated) reload();
        return send(
          200,
          JSON.stringify({
            defects,
            coverage: coverage(tested),
            benchmarks,
            storage: usage,
            choices: catalog(history),
            suites: suites.map((s) => s.slice(0, 4)),
            job,
            history: history.slice(0, 8),
            busy: !!child,
          }),
          "application/json",
        );
      }
      if (allowed.test(path)) {
        const file = resolve("." + path);
        if (realpathSync(file) !== file) return send(404);
        if (extname(file) === ".html") {
          const html = readFileSync(file, "utf8").replace(
            /<(nav|header)>/,
            '<$1><a href="/">← Command center</a> ',
          );
          return send(200, html, mime[".html"]);
        }
        return send(200, readFileSync(file), mime[extname(file)]);
      }
      if (!["/", "/center.css", "/center.js"].includes(path)) return send(404);
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      );
      const asset = path === "/" ? "/index.html" : path;
      return send(
        200,
        readFileSync(new URL("." + asset, import.meta.url)),
        mime[extname(asset)],
      );
    } catch {
      return send(404);
    }
  });
  server.shutdown = () => {
    stop();
    server.close();
  };
  return server;
}

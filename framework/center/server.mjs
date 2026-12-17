import { liveAnalytics } from "../bank/analytics.mjs";
import { candidates, replay } from "../bank/review.mjs";
import { liveRun, liveCoverage } from "../bank/live-coverage.mjs";
import { storage } from "../reporting/storage.mjs";
import { command, readRequest } from "./missions.mjs";
import { createServer } from "node:http";
import { fork, spawnSync } from "node:child_process";
import { readFileSync, realpathSync, existsSync, statSync } from "node:fs";
import { resolve, extname } from "node:path";
import { randomUUID } from "node:crypto";
import { rebuild, readHistory } from "../reporting/report.mjs";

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
export function center() {
  const retained = () =>
    readHistory(resolve("reports")).map(liveRun).filter(Boolean);
  let history = retained();
  let usage = storage();
  const revision = () =>
    statSync("reports/history.html", { throwIfNoEntry: false })?.mtimeMs;
  let updated = revision();
  function reload(clean = false) {
    if (clean) rebuild(resolve("reports"), true);
    history = retained();
    usage = storage();
    updated = revision();
    if (job?.result && !history.some((r) => r.id === job.result.id)) job = null;
  }
  let job = null,
    child = null;
  function update() {
    if (!job?.run) return;
    const r = readRun(job.run);
    const result = liveRun(r);
    if (!result || result.workflow !== job.id || result.id !== job.run) return;
    job.checks = r.checks
      .filter((c) => !c.source.endsWith("independent browser replay"))
      .map((c) => ({ name: c.name, kind: c.kind }));
    if (r.finished && existsSync(resolve("reports", r.id, "index.html")))
      job.result = result;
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
      env: {
        ...process.env,
        VIBIUM_CENTER: "1",
        VIBIUM_VERIFY: selection.bug ?? "",
      },
      detached: process.platform !== "win32",
      windowsHide: true,
      stdio: ["ignore", "ignore", "ignore", "ipc"],
    });
    child.on("message", (m) => {
      if (typeof m?.warming === "boolean") job.warming = m.warming;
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
          let input, spec, finding;
          try {
            input = await readRequest(req);
            if (
              ![
                "bank",
                "session",
                "transfer",
                "regression",
                "liveExplore",
                "visual",
                "liveVerify",
                "liveBenchmark",
              ].includes(input.mode)
            )
              throw Error("Only live bank checks are available.");
            if (input.mode === "liveVerify") {
              finding = replay(input, history);
              spec = command({ mode: finding.workflow }, {});
            } else spec = command(input, {});
          } catch (e) {
            return send(
              400,
              e instanceof SyntaxError || e instanceof TypeError
                ? "Invalid mission request."
                : e.message,
            );
          }
          if (child) return send(409);
          start(
            spec,
            finding
              ? { bug: finding.id, run: finding.run }
              : input.mode === "liveExplore"
                ? { goal: input.goal }
                : {},
          );
          return send(202);
        }
        return send(404);
      }
      if (req.method !== "GET") return send(405);
      if (path === "/state") {
        if (child) update();
        else if (revision() !== updated) reload();
        return send(
          200,
          JSON.stringify({
            analytics: liveAnalytics(history),
            lifecycle: candidates(history),
            coverage: liveCoverage(history),
            storage: usage,
            job,
            history,
            busy: !!child,
          }),
          "application/json",
        );
      }
      if (allowed.test(path)) {
        const id = path.split("/")[2];
        const evidence = liveRun(readRun(id));
        if (
          !evidence ||
          evidence.id !== id ||
          !(history.some((r) => r.id === id) || job?.result?.id === id)
        )
          return send(404);
        const file = resolve("." + path);
        if (realpathSync(file) !== file) return send(404);
        if (extname(file) === ".html") {
          const html = readFileSync(file, "utf8")
            .replace(
              /<nav>.*?<\/nav>/s,
              '<nav><a href="/#recent">Live history</a> | <a href="/#coverage">Live coverage</a></nav>',
            )
            .replace(/<(nav|header)>/, '<$1><a href="/">← Command center</a> ');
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

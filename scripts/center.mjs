import { center } from "../framework/center/server.mjs";
import { spawn } from "node:child_process";
const url = "http://127.0.0.1:4317/";
const server = center();
const open = () => {
  if (process.argv.includes("--open") && process.platform === "win32")
    spawn("explorer.exe", [url], { windowsHide: true, stdio: "ignore" }).on(
      "error",
      () => console.log("Open " + url),
    );
};
server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.log(
      "Port 4317 is in use. Checking for an existing command center.",
    );
    fetch(url + "state", {
      redirect: "error",
      signal: AbortSignal.timeout(2000),
    })
      .then((r) => r.json())
      .then((state) => {
        if (!Array.isArray(state.suites)) throw Error();
        console.log(url);
        open();
      })
      .catch(() => {
        console.error("Another application is using port 4317.");
        process.exitCode = 1;
      });
  } else {
    console.error(error.message);
    process.exitCode = 1;
  }
});
server.listen(4317, "127.0.0.1", () => {
  console.log(
    "Vibium Command Center  " +
      url +
      "\nKeep this window open. Press Ctrl+C to stop the server.",
  );
  open();
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => server.shutdown());

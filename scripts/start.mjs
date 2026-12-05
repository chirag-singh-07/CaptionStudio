import { spawn } from "node:child_process";

const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";
const rootDir = process.cwd();

function startProcess(label, args) {
  const child = spawn(npmCmd, args, {
    cwd: rootDir,
    env: process.env,
    stdio: "inherit",
    shell: isWin,
  });
  return child;
}

const web = startProcess("web", ["run", "start:web"]);
const worker = startProcess("worker", ["run", "worker:once"]);

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (isWin) {
    for (const child of [web, worker]) {
      if (child.pid) {
        spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
      }
    }
  } else {
    web.kill(signal);
    worker.kill(signal);
  }
  setTimeout(() => process.exit(0), 500);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

web.on("exit", () => {
  if (!shuttingDown) shutdown("SIGTERM");
});

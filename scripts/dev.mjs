import { spawn } from "node:child_process";
import path from "node:path";

const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";
const rootDir = process.cwd();

function startProcess(label, args) {
  const child = spawn(npmCmd, args, {
    cwd: rootDir,
    env: process.env,
    stdio: ["inherit", "pipe", "pipe"],
    shell: isWin,
  });

  const prefix = `[${label}] `;
  child.stdout?.on("data", (chunk) => {
    const lines = chunk.toString().split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (i === lines.length - 1 && lines[i] === "") continue;
      process.stdout.write(`${prefix}${lines[i]}\n`);
    }
  });

  child.stderr?.on("data", (chunk) => {
    const lines = chunk.toString().split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (i === lines.length - 1 && lines[i] === "") continue;
      process.stderr.write(`${prefix}${lines[i]}\n`);
    }
  });

  return child;
}

const web = startProcess("web", ["run", "dev:web"]);
const worker = startProcess("worker", ["run", "worker"]);

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\nStopping Caption Studio (${signal})...`);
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

web.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`[web] exited with code ${code}`);
    shutdown("SIGTERM");
  }
});

worker.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`[worker] exited with code ${code}`);
  }
});

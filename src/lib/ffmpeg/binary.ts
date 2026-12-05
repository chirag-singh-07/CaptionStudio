import { spawn } from "node:child_process";

export function getFfmpegBinary(): string {
  return process.env.FFMPEG_PATH || "ffmpeg";
}

export function getFfprobeBinary(): string {
  return process.env.FFPROBE_PATH || "ffprobe";
}

export interface ProcessResult {
  stdout: string;
  stderr: string;
  code: number;
}

export function runBinary(
  binary: string,
  args: string[],
  options?: {
    signal?: AbortSignal;
    onStderrLine?: (line: string) => void;
  }
): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, {
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let lineBuf = "";

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });

    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
      if (options?.onStderrLine) {
        lineBuf += chunk;
        const lines = lineBuf.split(/\r?\n/);
        lineBuf = lines.pop() ?? "";
        for (const line of lines) {
          if (line.trim()) options.onStderrLine(line);
        }
      }
    });

    const onAbort = () => {
      child.kill("SIGTERM");
    };
    if (options?.signal) {
      if (options.signal.aborted) {
        child.kill("SIGTERM");
      } else {
        options.signal.addEventListener("abort", onAbort, { once: true });
      }
    }

    child.on("error", (err: NodeJS.ErrnoException) => {
      options?.signal?.removeEventListener("abort", onAbort);
      if (err.code === "ENOENT") {
        reject(
          new Error(
            `${binary} was not found on PATH. Install FFmpeg and ensure ${binary} is accessible.`
          )
        );
      } else {
        reject(err);
      }
    });

    child.on("close", (code) => {
      options?.signal?.removeEventListener("abort", onAbort);
      if (lineBuf.trim() && options?.onStderrLine) {
        options.onStderrLine(lineBuf);
      }
      resolve({ stdout, stderr, code: code ?? 1 });
    });
  });
}

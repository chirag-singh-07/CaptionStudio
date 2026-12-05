import fs from "node:fs";
import path from "node:path";
import {
  claimNextQueuedJob,
  resetInterruptedProcessingJobs,
} from "@/features/jobs/repository";
import { ensureDatabaseReady } from "@/lib/database/client";
import { cleanupStaleRenderDirs, cleanupStaleTempDirs, ensureDataDirectories } from "@/lib/storage/paths";
import { processRenderJob } from "./processors/render";
import { processTranscriptionJob } from "./processors/transcribe";

function loadEnvFiles() {
  for (const filename of [".env", ".env.local"]) {
    const full = path.resolve(process.cwd(), filename);
    if (fs.existsSync(full) && typeof process.loadEnvFile === "function") {
      try {
        process.loadEnvFile(full);
      } catch {
        // ignore parse issues
      }
    }
  }
}

let running = true;

async function main() {
  loadEnvFiles();
  await ensureDataDirectories();
  await ensureDatabaseReady();
  await resetInterruptedProcessingJobs();
  await cleanupStaleTempDirs(12);
  await cleanupStaleRenderDirs(72);

  console.log("[worker] Caption Studio background worker is online and polling for jobs...");

  while (running) {
    try {
      const job = await claimNextQueuedJob();
      if (job) {
        console.log(`[worker] Claimed ${job.type} job ${job.id} for project ${job.projectId}`);
        if (job.type === "transcription") {
          await processTranscriptionJob(job);
        } else if (job.type === "render") {
          await processRenderJob(job);
        }
        console.log(`[worker] Finished job ${job.id}`);
        continue;
      }
    } catch (err) {
      console.error("[worker] Loop error:", err);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

process.on("SIGINT", () => {
  running = false;
  process.exit(0);
});

process.on("SIGTERM", () => {
  running = false;
  process.exit(0);
});

void main();

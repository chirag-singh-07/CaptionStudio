import fs from "node:fs/promises";
import path from "node:path";
import {
  completeJob,
  failJob,
  getJobById,
  updateJobProgress,
} from "@/features/jobs/repository";
import { getProjectById, updateProject } from "@/features/projects/repository";
import { runTranscriptionPipeline } from "@/features/transcription/pipeline";
import { getTempDir, getUploadsDir, resolveSafePath } from "@/lib/storage/paths";
import type { JobRecord, TranscriptionJobPayload } from "@/types/job";

export async function processTranscriptionJob(job: JobRecord): Promise<void> {
  const payload = JSON.parse(job.payloadJson) as TranscriptionJobPayload;
  const controller = new AbortController();
  const workingDir = getTempDir(job.id);

  // Poll DB periodically to honor user cancellation
  const cancelPoll = setInterval(async () => {
    try {
      const latest = await getJobById(job.id);
      if (latest?.status === "cancelled") {
        controller.abort();
      }
    } catch {
      // ignore transient DB read
    }
  }, 1000);

  try {
    await fs.mkdir(workingDir, { recursive: true });
    const project = await getProjectById(payload.projectId);
    if (!project) {
      throw new Error("Project was not found.");
    }
    if (!project.video) {
      throw new Error("Upload a video to this project before running transcription.");
    }
    if (!project.video.hasAudio) {
      throw new Error("The uploaded video has no audio track to transcribe.");
    }

    const videoPath = resolveSafePath(getUploadsDir(project.id), project.video.filename);
    await fs.access(videoPath);

    const result = await runTranscriptionPipeline({
      videoPath,
      workingDir,
      language: payload.language,
      maxWordsPerCaption: payload.maxWordsPerCaption ?? 6,
      defaultAnimation: project.styleSettings.animation.preset,
      defaultPosition: project.styleSettings.defaultPosition,
      signal: controller.signal,
      onProgress: async (evt) => {
        const latest = await getJobById(job.id);
        if (latest?.status === "cancelled") {
          controller.abort();
          return;
        }
        await updateJobProgress(job.id, {
          progress: evt.progress,
          stage: evt.stage,
          message: evt.message,
        });
      },
    });

    const latestBeforeSave = await getJobById(job.id);
    if (latestBeforeSave?.status === "cancelled") {
      return;
    }

    await updateProject(project.id, {
      language: payload.language,
      detectedLanguage: result.detectedLanguage,
      captions: result.captions,
    });

    await completeJob(job.id, {
      message: `Transcribed ${result.captions.length} captions (${result.detectedLanguage})`,
      resultJson: JSON.stringify({
        captionCount: result.captions.length,
        wordCount: result.wordCount,
        detectedLanguage: result.detectedLanguage,
      }),
    });
  } catch (err) {
    const latest = await getJobById(job.id);
    if (latest?.status === "cancelled" || controller.signal.aborted) {
      return;
    }
    const message = err instanceof Error ? err.message : "Transcription failed.";
    await failJob(job.id, message);
  } finally {
    clearInterval(cancelPoll);
    await fs.rm(workingDir, { recursive: true, force: true }).catch(() => {});
  }
}

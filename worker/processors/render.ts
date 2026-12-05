import fsSync from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { makeCancelSignal, renderMedia, selectComposition } from "@remotion/renderer";
import {
  completeJob,
  failJob,
  getJobById,
  updateJobProgress,
} from "@/features/jobs/repository";
import { getProjectById } from "@/features/projects/repository";
import { computeOutputDimensions } from "@/features/rendering/dimensions";
import { getFfmpegBinary, runBinary } from "@/lib/ffmpeg/binary";
import {
  checkDiskSpace,
  getFontsDir,
  getRendersDir,
  getTempDir,
  getUploadsDir,
  resolveSafePath,
  sanitizeFilename,
} from "@/lib/storage/paths";
import type { JobRecord, RenderJobPayload } from "@/types/job";

let cachedBundleLocation: string | null = null;

async function getRemotionBundle(): Promise<string> {
  if (cachedBundleLocation && fsSync.existsSync(cachedBundleLocation)) {
    return cachedBundleLocation;
  }
  const entryPoint = path.resolve(process.cwd(), "src/remotion/index.ts");
  cachedBundleLocation = await bundle({
    entryPoint,
    webpackOverride: (config) => ({
      ...config,
      resolve: {
        ...config.resolve,
        alias: {
          ...(config.resolve?.alias ?? {}),
          "@": path.resolve(process.cwd(), "src"),
        },
      },
    }),
    onProgress: () => {},
  });
  return cachedBundleLocation;
}

function startLocalMediaServer(params: {
  videoPath: string;
  mimeType: string;
  fontPath?: string;
}): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const urlPath = req.url?.split("?")[0] ?? "/";
        if (urlPath === "/video") {
          const stat = await fs.stat(params.videoPath);
          const range = req.headers.range;
          if (range) {
            const match = /bytes=(\d+)-(\d*)/.exec(range);
            const start = match ? Number(match[1]) : 0;
            const end = match && match[2] ? Math.min(stat.size - 1, Number(match[2])) : stat.size - 1;
            res.writeHead(206, {
              "Content-Range": `bytes ${start}-${end}/${stat.size}`,
              "Accept-Ranges": "bytes",
              "Content-Length": end - start + 1,
              "Content-Type": params.mimeType || "video/mp4",
            });
            fsSync.createReadStream(params.videoPath, { start, end }).pipe(res);
          } else {
            res.writeHead(200, {
              "Content-Length": stat.size,
              "Accept-Ranges": "bytes",
              "Content-Type": params.mimeType || "video/mp4",
            });
            fsSync.createReadStream(params.videoPath).pipe(res);
          }
          return;
        }

        if (urlPath === "/font" && params.fontPath) {
          const stat = await fs.stat(params.fontPath);
          res.writeHead(200, {
            "Content-Length": stat.size,
            "Content-Type": "application/octet-stream",
            "Access-Control-Allow-Origin": "*",
          });
          fsSync.createReadStream(params.fontPath).pipe(res);
          return;
        }

        res.writeHead(404);
        res.end("Not found");
      } catch {
        if (!res.headersSent) {
          res.writeHead(500);
          res.end("Media stream error");
        }
      }
    });

    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        reject(new Error("Failed to bind local render media server."));
        return;
      }
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise<void>((resClose) => {
            server.close(() => resClose());
          }),
      });
    });
  });
}

export async function processRenderJob(job: JobRecord): Promise<void> {
  const payload = JSON.parse(job.payloadJson) as RenderJobPayload;
  const workingDir = getTempDir(job.id);
  const renderOutputDir = getRendersDir(job.id);
  const { cancelSignal, cancel } = makeCancelSignal();
  const abortController = new AbortController();
  let mediaServer: { baseUrl: string; close: () => Promise<void> } | null = null;
  let cancelled = false;

  const cancelPoll = setInterval(async () => {
    try {
      const latest = await getJobById(job.id);
      if (latest?.status === "cancelled") {
        cancelled = true;
        cancel();
        abortController.abort();
      }
    } catch {
      // ignore transient poll errors
    }
  }, 1000);

  try {
    const space = await checkDiskSpace(250 * 1024 * 1024);
    if (!space.ok) {
      throw new Error("Insufficient disk space to render video (at least 250 MB free required).");
    }

    await fs.mkdir(workingDir, { recursive: true });
    await fs.mkdir(renderOutputDir, { recursive: true });

    const project = await getProjectById(payload.projectId);
    if (!project) {
      throw new Error("Project was not found.");
    }
    if (!project.video) {
      throw new Error("Upload a video before exporting.");
    }

    const videoPath = resolveSafePath(getUploadsDir(project.id), project.video.filename);
    await fs.access(videoPath);

    let customFontPath: string | undefined;
    if (project.styleSettings.typography.customFontUrl) {
      const fontBasename = path.basename(project.styleSettings.typography.customFontUrl.split("?")[0]);
      const candidateFont = resolveSafePath(getFontsDir(project.id), fontBasename);
      if (fsSync.existsSync(candidateFont)) {
        customFontPath = candidateFont;
      }
    }

    await updateJobProgress(job.id, {
      progress: 5,
      stage: "bundling",
      message: "Preparing Remotion composition bundle...",
    });

    const serveUrl = await getRemotionBundle();
    mediaServer = await startLocalMediaServer({
      videoPath,
      mimeType: project.video.mimeType,
      fontPath: customFontPath,
    });

    const settings = payload.exportSettings;
    const { width, height } = computeOutputDimensions(
      settings.aspectRatio,
      settings.resolution,
      project.video
    );
    const fps = settings.fps || 30;
    const durationSec = Math.max(
      project.video.duration,
      project.captions.reduce((m, c) => Math.max(m, c.end), 0),
      1
    );
    const durationInFrames = Math.max(1, Math.ceil(durationSec * fps));

    const effectiveStyle = customFontPath
      ? {
          ...project.styleSettings,
          typography: {
            ...project.styleSettings.typography,
            customFontUrl: `${mediaServer.baseUrl}/font`,
          },
        }
      : project.styleSettings;

    const inputProps = {
      videoSrc: `${mediaServer.baseUrl}/video`,
      captions: project.captions,
      styleSettings: effectiveStyle,
      showCaptions: settings.showCaptions,
      isRendering: true,
      muted: true,
      width,
      height,
      fps,
      durationInFrames,
    };

    const composition = await selectComposition({
      serveUrl,
      id: "CaptionStudioVideo",
      inputProps,
    });

    const rawVideoPath = path.join(workingDir, "rendered-video.mp4");
    const crf = settings.quality === "ultra" ? 14 : settings.quality === "high" ? 18 : 23;
    const startedMs = Date.now();

    await updateJobProgress(job.id, {
      progress: 12,
      stage: "rendering_frames",
      message: `Rendering ${width}x${height} @ ${fps}fps...`,
    });

    await renderMedia({
      composition: {
        ...composition,
        width,
        height,
        fps,
        durationInFrames,
      },
      serveUrl,
      codec: "h264",
      crf,
      pixelFormat: "yuv420p",
      muted: true,
      outputLocation: rawVideoPath,
      inputProps,
      cancelSignal,
      onProgress: ({ progress }) => {
        const pct = Math.min(88, 12 + Math.round(progress * 76));
        const elapsedSec = (Date.now() - startedMs) / 1000;
        const eta =
          progress > 0.03 ? Math.max(1, Math.round((elapsedSec / progress) * (1 - progress))) : null;
        void updateJobProgress(job.id, {
          progress: pct,
          stage: "rendering_frames",
          message: `Rendering video frames (${Math.round(progress * 100)}%)...`,
          etaSeconds: eta,
        });
      },
    });

    if (cancelled) return;

    await updateJobProgress(job.id, {
      progress: 92,
      stage: "muxing_audio",
      message: settings.preserveAudio && project.video.hasAudio
        ? "Synchronizing original audio track with FFmpeg..."
        : "Finalizing MP4 container...",
    });

    const cleanName = sanitizeFilename(settings.filename.replace(/\.mp4$/i, ""), "caption-studio-export");
    const finalOutputPath = path.join(renderOutputDir, `${cleanName}.mp4`);

    const ffmpegArgs =
      settings.preserveAudio && project.video.hasAudio
        ? [
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            rawVideoPath,
            "-i",
            videoPath,
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-af",
            "aresample=async=1:first_pts=0",
            "-shortest",
            "-movflags",
            "+faststart",
            finalOutputPath,
          ]
        : [
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            rawVideoPath,
            "-c:v",
            "copy",
            "-an",
            "-movflags",
            "+faststart",
            finalOutputPath,
          ];

    const muxRes = await runBinary(getFfmpegBinary(), ffmpegArgs, {
      signal: abortController.signal,
    });
    if (muxRes.code !== 0) {
      throw new Error(`FFmpeg muxing failed: ${muxRes.stderr.trim()}`);
    }

    const finalStat = await fs.stat(finalOutputPath);
    if (!finalStat.size) {
      throw new Error("Rendered video file was empty.");
    }

    await completeJob(job.id, {
      outputPath: finalOutputPath,
      message: `Export ready (${(finalStat.size / (1024 * 1024)).toFixed(1)} MB)`,
      resultJson: JSON.stringify({
        filename: `${cleanName}.mp4`,
        sizeBytes: finalStat.size,
        width,
        height,
        fps,
      }),
    });
  } catch (err) {
    if (cancelled) return;
    const message = err instanceof Error ? err.message : "Video rendering failed.";
    await failJob(job.id, message);
  } finally {
    clearInterval(cancelPoll);
    if (mediaServer) {
      await mediaServer.close().catch(() => {});
    }
    await fs.rm(workingDir, { recursive: true, force: true }).catch(() => {});
  }
}

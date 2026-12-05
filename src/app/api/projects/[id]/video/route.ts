import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import Busboy from "busboy";
import { NextRequest, NextResponse } from "next/server";
import { getProjectById, updateProject } from "@/features/projects/repository";
import { generateThumbnail } from "@/lib/ffmpeg/ffmpeg";
import { probeMediaFile } from "@/lib/ffmpeg/ffprobe";
import {
  checkDiskSpace,
  getThumbnailsDir,
  getUploadsDir,
  resolveSafePath,
  sanitizeFilename,
} from "@/lib/storage/paths";
import type { VideoMetadata } from "@/types/project";

const ALLOWED_EXTENSIONS = new Set([".mp4", ".mov", ".webm", ".mkv", ".m4v", ".avi"]);
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB streaming limit

function parseMultipartVideoToDisk(
  req: NextRequest,
  destDir: string
): Promise<{ savedPath: string; originalName: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      reject(new Error("Expected multipart/form-data upload."));
      return;
    }
    if (!req.body) {
      reject(new Error("Empty upload body."));
      return;
    }

    const bb = Busboy({
      headers: { "content-type": contentType },
      limits: {
        files: 1,
        fileSize: MAX_UPLOAD_BYTES,
      },
    });

    let fileReceived = false;
    let savedPath = "";
    let originalName = "";
    let mimeType = "video/mp4";
    let writeDone: Promise<void> | null = null;
    let rejected = false;

    const fail = (err: Error) => {
      if (rejected) return;
      rejected = true;
      if (savedPath) {
        void fs.unlink(savedPath).catch(() => {});
      }
      reject(err);
    };

    bb.on("file", (_fieldname, fileStream, info) => {
      fileReceived = true;
      originalName = info.filename || "video.mp4";
      mimeType = info.mimeType || "video/mp4";
      const ext = path.extname(originalName).toLowerCase() || ".mp4";

      if (!ALLOWED_EXTENSIONS.has(ext) && !mimeType.startsWith("video/")) {
        fileStream.resume();
        fail(new Error(`Unsupported video format (${ext}). Use MP4, MOV, WebM, MKV, or M4V.`));
        return;
      }

      const safeBase = sanitizeFilename(path.basename(originalName, ext), "video");
      const targetFilename = `${Date.now()}-${crypto.randomUUID().slice(0, 6)}-${safeBase}${ext}`;
      savedPath = resolveSafePath(destDir, targetFilename);

      const writeStream = fsSync.createWriteStream(savedPath);
      writeDone = new Promise<void>((resWrite, rejWrite) => {
        writeStream.on("finish", resWrite);
        writeStream.on("error", rejWrite);
      });

      fileStream.on("limit", () => {
        writeStream.destroy();
        fail(new Error("Video exceeds maximum supported upload size (2 GB)."));
      });
      fileStream.on("error", (err) => {
        writeStream.destroy();
        fail(err);
      });
      fileStream.pipe(writeStream);
    });

    bb.on("error", (err: Error) => fail(err));
    bb.on("finish", async () => {
      if (rejected) return;
      if (!fileReceived || !savedPath || !writeDone) {
        fail(new Error("No video file was included in the upload."));
        return;
      }
      try {
        await writeDone;
        resolve({ savedPath, originalName, mimeType });
      } catch (err) {
        fail(err instanceof Error ? err : new Error("Failed to write uploaded file."));
      }
    });

    const nodeStream = Readable.fromWeb(req.body as unknown as WebReadableStream);
    nodeStream.on("error", (err) => fail(err));
    nodeStream.pipe(bb);
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  let uploadedFilePath = "";
  try {
    const { id } = await context.params;
    const project = await getProjectById(id);
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const disk = await checkDiskSpace(200 * 1024 * 1024);
    if (!disk.ok) {
      return NextResponse.json(
        { error: "Insufficient free disk space on server to store video." },
        { status: 507 }
      );
    }

    const uploadDir = getUploadsDir(id);
    await fs.mkdir(uploadDir, { recursive: true });

    const { savedPath, originalName, mimeType } = await parseMultipartVideoToDisk(req, uploadDir);
    uploadedFilePath = savedPath;

    const probed = await probeMediaFile(savedPath);
    const thumbDir = getThumbnailsDir(id);
    const thumbFilename = `thumb-${Date.now()}.jpg`;
    const thumbPath = resolveSafePath(thumbDir, thumbFilename);
    await generateThumbnail(savedPath, thumbPath, Math.min(1.5, probed.duration * 0.15)).catch(
      () => {}
    );

    // Clean up previous video & thumbnail if replacing
    if (project.video) {
      const oldVideo = resolveSafePath(uploadDir, project.video.filename);
      if (oldVideo !== savedPath) {
        await fs.unlink(oldVideo).catch(() => {});
      }
      if (project.video.thumbnailPath) {
        const oldThumb = resolveSafePath(thumbDir, project.video.thumbnailPath);
        await fs.unlink(oldThumb).catch(() => {});
      }
    }

    const hasThumb = fsSync.existsSync(thumbPath);
    const metadata: VideoMetadata = {
      filename: path.basename(savedPath),
      originalName,
      mimeType,
      sizeBytes: probed.sizeBytes,
      duration: probed.duration,
      width: probed.width,
      height: probed.height,
      fps: probed.fps,
      aspectRatio: probed.aspectRatio,
      hasAudio: probed.hasAudio,
      audioCodec: probed.audioCodec,
      videoCodec: probed.videoCodec,
      thumbnailPath: hasThumb ? thumbFilename : undefined,
    };

    const updated = await updateProject(id, { video: metadata });
    return NextResponse.json({ project: updated, video: metadata }, { status: 201 });
  } catch (err) {
    if (uploadedFilePath) {
      await fs.unlink(uploadedFilePath).catch(() => {});
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Video upload failed" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const project = await getProjectById(id);
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    if (project.video) {
      const uploadDir = getUploadsDir(id);
      const thumbDir = getThumbnailsDir(id);
      await fs.unlink(resolveSafePath(uploadDir, project.video.filename)).catch(() => {});
      if (project.video.thumbnailPath) {
        await fs.unlink(resolveSafePath(thumbDir, project.video.thumbnailPath)).catch(() => {});
      }
    }

    const updated = await updateProject(id, { video: null });
    return NextResponse.json({ project: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to remove video" },
      { status: 500 }
    );
  }
}

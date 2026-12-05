import fsSync from "node:fs";
import fs from "node:fs/promises";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { getProjectById } from "@/features/projects/repository";
import { getUploadsDir, resolveSafePath } from "@/lib/storage/paths";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const project = await getProjectById(id);
    if (!project || !project.video) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 });
    }

    const filePath = resolveSafePath(getUploadsDir(id), project.video.filename);
    const stat = await fs.stat(filePath).catch(() => null);
    if (!stat) {
      return NextResponse.json({ error: "Video file missing on disk" }, { status: 404 });
    }

    const total = stat.size;
    const range = req.headers.get("range");
    const contentType = project.video.mimeType || "video/mp4";

    if (range) {
      const match = /bytes=(\d+)-(\d*)/.exec(range);
      const start = match ? Math.min(total - 1, Number(match[1])) : 0;
      const end =
        match && match[2] ? Math.min(total - 1, Number(match[2])) : Math.min(total - 1, start + 4 * 1024 * 1024);

      const nodeStream = fsSync.createReadStream(filePath, { start, end });
      const webStream = Readable.toWeb(nodeStream) as ReadableStream;

      return new NextResponse(webStream, {
        status: 206,
        headers: {
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Accept-Ranges": "bytes",
          "Content-Length": String(end - start + 1),
          "Content-Type": contentType,
          "Cache-Control": "no-store",
        },
      });
    }

    const nodeStream = fsSync.createReadStream(filePath);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;

    return new NextResponse(webStream, {
      status: 200,
      headers: {
        "Content-Length": String(total),
        "Accept-Ranges": "bytes",
        "Content-Type": contentType,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to stream video" },
      { status: 500 }
    );
  }
}

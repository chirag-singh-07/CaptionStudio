import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { getJobById } from "@/features/jobs/repository";
import { getRendersDir, resolveSafePath } from "@/lib/storage/paths";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  try {
    const { jobId } = await context.params;
    const job = await getJobById(jobId);
    if (!job || job.type !== "render") {
      return NextResponse.json({ error: "Render job not found" }, { status: 404 });
    }
    if (job.status !== "completed" || !job.outputPath) {
      return NextResponse.json({ error: "Rendered file is not ready yet" }, { status: 409 });
    }

    const safeFile = resolveSafePath(getRendersDir(jobId), path.basename(job.outputPath));
    const stat = await fs.stat(safeFile).catch(() => null);
    if (!stat || !stat.size) {
      return NextResponse.json({ error: "Rendered video file was not found on disk" }, { status: 404 });
    }

    const stream = Readable.toWeb(fsSync.createReadStream(safeFile)) as ReadableStream;
    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": "video/mp4",
        "Content-Length": String(stat.size),
        "Content-Disposition": `attachment; filename="${path.basename(safeFile)}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Download failed" },
      { status: 500 }
    );
  }
}

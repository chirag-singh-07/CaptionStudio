import fs from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { getProjectById } from "@/features/projects/repository";
import { getThumbnailsDir, resolveSafePath } from "@/lib/storage/paths";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const project = await getProjectById(id);
    if (!project?.video?.thumbnailPath) {
      return NextResponse.json({ error: "Thumbnail not found" }, { status: 404 });
    }

    const thumbPath = resolveSafePath(getThumbnailsDir(id), project.video.thumbnailPath);
    const bytes = await fs.readFile(thumbPath).catch(() => null);
    if (!bytes) {
      return NextResponse.json({ error: "Thumbnail file missing" }, { status: 404 });
    }

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "Failed to load thumbnail" }, { status: 500 });
  }
}

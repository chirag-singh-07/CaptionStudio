import { NextRequest, NextResponse } from "next/server";
import { captionsToSrt, captionsToVtt, projectToBackupJson } from "@/features/captions/exporters";
import { getProjectById } from "@/features/projects/repository";
import { sanitizeFilename } from "@/lib/storage/paths";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string; format: string }> }
) {
  try {
    const { id, format } = await context.params;
    const project = await getProjectById(id);
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const baseName = sanitizeFilename(project.name, "caption-studio");

    if (format === "srt") {
      const content = captionsToSrt(project.captions);
      return new NextResponse(content, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseName}.srt"`,
        },
      });
    }

    if (format === "vtt") {
      const content = captionsToVtt(project.captions);
      return new NextResponse(content, {
        status: 200,
        headers: {
          "Content-Type": "text/vtt; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseName}.vtt"`,
        },
      });
    }

    if (format === "json") {
      const content = projectToBackupJson(project);
      return new NextResponse(content, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseName}.captionstudio.json"`,
        },
      });
    }

    return NextResponse.json({ error: "Unsupported export format. Use srt, vtt, or json." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Export failed" },
      { status: 500 }
    );
  }
}

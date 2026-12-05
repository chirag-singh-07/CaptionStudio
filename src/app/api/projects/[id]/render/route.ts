import { NextRequest, NextResponse } from "next/server";
import { createJob } from "@/features/jobs/repository";
import { getProjectById } from "@/features/projects/repository";
import { exportSettingsSchema } from "@/lib/validation/schemas";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const project = await getProjectById(id);
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    if (!project.video) {
      return NextResponse.json({ error: "Upload a video before rendering." }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const parsed = exportSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid export settings" },
        { status: 400 }
      );
    }

    const job = await createJob({
      projectId: id,
      type: "render",
      payload: {
        projectId: id,
        exportSettings: parsed.data,
      },
      message: "Queued MP4 render job",
    });

    return NextResponse.json({ job }, { status: 202 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to queue render" },
      { status: 500 }
    );
  }
}

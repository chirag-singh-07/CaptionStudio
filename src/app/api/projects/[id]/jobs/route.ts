import { NextRequest, NextResponse } from "next/server";
import { listProjectJobs } from "@/features/jobs/repository";
import { getProjectById } from "@/features/projects/repository";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const project = await getProjectById(id);
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    const jobs = await listProjectJobs(id);
    return NextResponse.json({ jobs });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load jobs" },
      { status: 500 }
    );
  }
}

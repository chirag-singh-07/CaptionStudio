import { NextRequest, NextResponse } from "next/server";
import { duplicateProject } from "@/features/projects/repository";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const copy = await duplicateProject(id);
    if (!copy) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    return NextResponse.json({ project: copy }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to duplicate project" },
      { status: 500 }
    );
  }
}

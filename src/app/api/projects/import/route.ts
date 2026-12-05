import { NextRequest, NextResponse } from "next/server";
import { createProject } from "@/features/projects/repository";
import { importProjectSchema } from "@/lib/validation/schemas";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = importProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid project import JSON" },
        { status: 400 }
      );
    }

    const project = await createProject({
      name: parsed.data.name || "Imported Project",
      aspectRatio: parsed.data.aspectRatio ?? "9:16",
      language: parsed.data.language ?? "auto",
      styleSettings: parsed.data.styleSettings,
      captions: parsed.data.captions,
      timelineZoom: parsed.data.timelineZoom ?? 60,
    });

    return NextResponse.json({ project }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to import project" },
      { status: 500 }
    );
  }
}

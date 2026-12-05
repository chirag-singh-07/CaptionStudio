import { NextRequest, NextResponse } from "next/server";
import { createJob } from "@/features/jobs/repository";
import { getProjectById } from "@/features/projects/repository";
import { resolveTranscriptionBackend } from "@/features/transcription/config";
import { startTranscriptionSchema } from "@/lib/validation/schemas";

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
      return NextResponse.json({ error: "Upload a video before transcribing." }, { status: 400 });
    }
    if (!project.video.hasAudio) {
      return NextResponse.json({ error: "This video does not contain an audio track." }, { status: 400 });
    }
    const backend = resolveTranscriptionBackend();
    if (!backend.configured) {
      return NextResponse.json(
        {
          error:
            "Speech transcription API key is not configured. Add NVIDIA_API_KEY (nvapi-...) or OPENAI_API_KEY (sk-...) to .env and restart Caption Studio.",
        },
        { status: 503 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const parsed = startTranscriptionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid transcription options" },
        { status: 400 }
      );
    }

    const job = await createJob({
      projectId: id,
      type: "transcription",
      payload: {
        projectId: id,
        language: parsed.data.language,
        maxWordsPerCaption: parsed.data.maxWordsPerCaption,
      },
      message: `Queued ${parsed.data.language.toUpperCase()} transcription`,
    });

    return NextResponse.json({ job }, { status: 202 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to queue transcription" },
      { status: 500 }
    );
  }
}

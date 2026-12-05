import { NextResponse } from "next/server";
import { resolveTranscriptionBackend } from "@/features/transcription/config";
import { ensureDatabaseReady } from "@/lib/database/client";
import { getFfmpegBinary, getFfprobeBinary, runBinary } from "@/lib/ffmpeg/binary";
import { ensureDataDirectories } from "@/lib/storage/paths";

export async function GET() {
  try {
    await ensureDataDirectories();
    await ensureDatabaseReady();

    const [ffmpegRes, ffprobeRes] = await Promise.all([
      runBinary(getFfmpegBinary(), ["-version"]).catch(() => ({ code: 1, stdout: "", stderr: "" })),
      runBinary(getFfprobeBinary(), ["-version"]).catch(() => ({ code: 1, stdout: "", stderr: "" })),
    ]);

    const backend = resolveTranscriptionBackend();

    return NextResponse.json({
      ok: true,
      database: "ready",
      ffmpeg: ffmpegRes.code === 0,
      ffprobe: ffprobeRes.code === 0,
      openaiConfigured: backend.configured,
      transcriptionConfigured: backend.configured,
      transcriptionProvider: backend.provider,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Health check failed" },
      { status: 500 }
    );
  }
}

import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getProjectById, updateProject } from "@/features/projects/repository";
import { getFontsDir, resolveSafePath, sanitizeFilename } from "@/lib/storage/paths";

const ALLOWED_FONT_EXTS = new Set([".ttf", ".otf", ".woff", ".woff2"]);
const MAX_FONT_BYTES = 15 * 1024 * 1024;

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

    const formData = await req.formData();
    const file = formData.get("font");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Choose a font file (.ttf, .otf, .woff, .woff2)." }, { status: 400 });
    }
    if (file.size > MAX_FONT_BYTES) {
      return NextResponse.json({ error: "Font file exceeds 15 MB limit." }, { status: 400 });
    }

    const ext = path.extname(file.name).toLowerCase();
    if (!ALLOWED_FONT_EXTS.has(ext)) {
      return NextResponse.json({ error: "Unsupported font format. Use .ttf, .otf, .woff, or .woff2." }, { status: 400 });
    }

    const safeName = sanitizeFilename(file.name, `custom${ext}`);
    const fontDir = getFontsDir(id);
    await fs.mkdir(fontDir, { recursive: true });
    const targetPath = resolveSafePath(fontDir, safeName);
    const buf = Buffer.from(await file.arrayBuffer());
    await fs.writeFile(targetPath, buf);

    const familyName = path.basename(safeName, ext).replace(/[^a-zA-Z0-9 _-]/g, "").trim() || "CustomFont";
    const fontUrl = `/api/projects/${id}/font/${encodeURIComponent(safeName)}`;

    const updated = await updateProject(id, {
      styleSettings: {
        ...project.styleSettings,
        typography: {
          ...project.styleSettings.typography,
          customFontName: familyName,
          customFontUrl: fontUrl,
        },
      },
    });

    return NextResponse.json({ project: updated, fontName: familyName, fontUrl });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to upload font" },
      { status: 500 }
    );
  }
}

import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getFontsDir, resolveSafePath } from "@/lib/storage/paths";

const MIME_MAP: Record<string, string> = {
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string; filename: string }> }
) {
  try {
    const { id, filename } = await context.params;
    const safePath = resolveSafePath(getFontsDir(id), decodeURIComponent(filename));
    const bytes = await fs.readFile(safePath).catch(() => null);
    if (!bytes) {
      return NextResponse.json({ error: "Font not found" }, { status: 404 });
    }
    const ext = path.extname(safePath).toLowerCase();
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": MIME_MAP[ext] || "application/octet-stream",
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "Invalid font request" }, { status: 400 });
  }
}

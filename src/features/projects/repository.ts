import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { desc, eq } from "drizzle-orm";
import { ensureDatabaseReady } from "@/lib/database/client";
import { projects } from "@/lib/database/schema";
import { createDefaultStyleSettings } from "@/features/captions/presets";
import { getFontsDir, getThumbnailsDir, getUploadsDir } from "@/lib/storage/paths";
import type { CaptionItem, ProjectStyleSettings } from "@/types/caption";
import type { AspectRatio, ProjectData, ProjectSummary, TranscriptionLanguage, VideoMetadata } from "@/types/project";

function mapRowToProjectData(row: typeof projects.$inferSelect): ProjectData {
  const video = row.videoJson ? (JSON.parse(row.videoJson) as VideoMetadata) : null;
  const styleSettings = JSON.parse(row.styleSettingsJson) as ProjectStyleSettings;
  const captions = JSON.parse(row.captionsJson) as CaptionItem[];

  return {
    id: row.id,
    name: row.name,
    aspectRatio: row.aspectRatio as AspectRatio,
    language: row.language as TranscriptionLanguage,
    detectedLanguage: row.detectedLanguage,
    video,
    styleSettings,
    captions,
    timelineZoom: row.timelineZoom,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const db = await ensureDatabaseReady();
  const rows = await db.select().from(projects).orderBy(desc(projects.updatedAt));
  return rows.map((row) => {
    const video = row.videoJson ? (JSON.parse(row.videoJson) as VideoMetadata) : null;
    const captions = JSON.parse(row.captionsJson) as CaptionItem[];
    return {
      id: row.id,
      name: row.name,
      aspectRatio: row.aspectRatio as AspectRatio,
      language: row.language as TranscriptionLanguage,
      detectedLanguage: row.detectedLanguage,
      video,
      captionCount: captions.length,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });
}

export async function getProjectById(id: string): Promise<ProjectData | null> {
  const db = await ensureDatabaseReady();
  const rows = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  if (!rows.length) return null;
  return mapRowToProjectData(rows[0]);
}

export async function createProject(input: {
  name: string;
  aspectRatio?: AspectRatio;
  language?: TranscriptionLanguage;
  styleSettings?: ProjectStyleSettings;
  captions?: CaptionItem[];
  timelineZoom?: number;
}): Promise<ProjectData> {
  const db = await ensureDatabaseReady();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const styleSettings = input.styleSettings ?? createDefaultStyleSettings("creator-style");

  const record = {
    id,
    name: input.name.trim() || "Untitled Project",
    aspectRatio: input.aspectRatio ?? "9:16",
    language: input.language ?? "auto",
    detectedLanguage: null,
    videoJson: null,
    styleSettingsJson: JSON.stringify(styleSettings),
    captionsJson: JSON.stringify(input.captions ?? []),
    timelineZoom: input.timelineZoom ?? 60,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(projects).values(record);
  return mapRowToProjectData(record);
}

export async function updateProject(
  id: string,
  updates: {
    name?: string;
    aspectRatio?: AspectRatio;
    language?: TranscriptionLanguage;
    detectedLanguage?: string | null;
    video?: VideoMetadata | null;
    styleSettings?: ProjectStyleSettings;
    captions?: CaptionItem[];
    timelineZoom?: number;
  }
): Promise<ProjectData | null> {
  const db = await ensureDatabaseReady();
  const existing = await getProjectById(id);
  if (!existing) return null;

  const now = new Date().toISOString();
  const patch: Partial<typeof projects.$inferInsert> = {
    updatedAt: now,
  };

  if (updates.name !== undefined) patch.name = updates.name.trim() || existing.name;
  if (updates.aspectRatio !== undefined) patch.aspectRatio = updates.aspectRatio;
  if (updates.language !== undefined) patch.language = updates.language;
  if (updates.detectedLanguage !== undefined) patch.detectedLanguage = updates.detectedLanguage;
  if (updates.video !== undefined) {
    patch.videoJson = updates.video ? JSON.stringify(updates.video) : null;
  }
  if (updates.styleSettings !== undefined) {
    patch.styleSettingsJson = JSON.stringify(updates.styleSettings);
  }
  if (updates.captions !== undefined) {
    patch.captionsJson = JSON.stringify(updates.captions);
  }
  if (updates.timelineZoom !== undefined) patch.timelineZoom = updates.timelineZoom;

  await db.update(projects).set(patch).where(eq(projects.id, id));
  return getProjectById(id);
}

export async function duplicateProject(id: string): Promise<ProjectData | null> {
  const existing = await getProjectById(id);
  if (!existing) return null;

  const copy = await createProject({
    name: `${existing.name} (Copy)`,
    aspectRatio: existing.aspectRatio,
    language: existing.language,
    styleSettings: existing.styleSettings,
    captions: existing.captions,
    timelineZoom: existing.timelineZoom,
  });

  if (existing.video) {
    const srcUploadDir = getUploadsDir(existing.id);
    const destUploadDir = getUploadsDir(copy.id);
    await fs.mkdir(destUploadDir, { recursive: true });
    const srcVideo = path.join(srcUploadDir, existing.video.filename);
    const destVideo = path.join(destUploadDir, existing.video.filename);
    await fs.copyFile(srcVideo, destVideo).catch(() => {});

    let copiedThumb: string | undefined;
    if (existing.video.thumbnailPath) {
      const srcThumbDir = getThumbnailsDir(existing.id);
      const destThumbDir = getThumbnailsDir(copy.id);
      await fs.mkdir(destThumbDir, { recursive: true });
      const thumbName = path.basename(existing.video.thumbnailPath);
      await fs.copyFile(path.join(srcThumbDir, thumbName), path.join(destThumbDir, thumbName)).catch(() => {});
      copiedThumb = thumbName;
    }

    return updateProject(copy.id, {
      detectedLanguage: existing.detectedLanguage,
      video: {
        ...existing.video,
        thumbnailPath: copiedThumb,
      },
    });
  }

  return copy;
}

export async function deleteProject(id: string): Promise<boolean> {
  const db = await ensureDatabaseReady();
  const existing = await getProjectById(id);
  if (!existing) return false;

  await db.delete(projects).where(eq(projects.id, id));

  await Promise.all([
    fs.rm(getUploadsDir(id), { recursive: true, force: true }).catch(() => {}),
    fs.rm(getThumbnailsDir(id), { recursive: true, force: true }).catch(() => {}),
    fs.rm(getFontsDir(id), { recursive: true, force: true }).catch(() => {}),
  ]);

  return true;
}

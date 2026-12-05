import fs from "node:fs/promises";
import path from "node:path";

export function getDataRoot(): string {
  const configured = process.env.CAPTION_STUDIO_DATA_DIR || "./data";
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), configured);
}

export function getUploadsDir(projectId?: string): string {
  const base = path.join(getDataRoot(), "uploads");
  return projectId ? resolveSafePath(base, projectId) : base;
}

export function getThumbnailsDir(projectId?: string): string {
  const base = path.join(getDataRoot(), "thumbnails");
  return projectId ? resolveSafePath(base, projectId) : base;
}

export function getFontsDir(projectId?: string): string {
  const base = path.join(getDataRoot(), "fonts");
  return projectId ? resolveSafePath(base, projectId) : base;
}

export function getRendersDir(jobId?: string): string {
  const base = path.join(getDataRoot(), "renders");
  return jobId ? resolveSafePath(base, jobId) : base;
}

export function getTempDir(jobId?: string): string {
  const base = path.join(getDataRoot(), "tmp");
  return jobId ? resolveSafePath(base, jobId) : base;
}

export function resolveSafePath(baseDir: string, ...segments: string[]): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...segments);
  const relative = path.relative(resolvedBase, resolvedTarget);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Invalid file path outside allowed storage directory.");
  }
  return resolvedTarget;
}

export function sanitizeFilename(name: string, fallback = "file"): string {
  const base = path.basename(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim();
  return base || fallback;
}

export async function ensureDataDirectories(): Promise<void> {
  await Promise.all([
    fs.mkdir(getDataRoot(), { recursive: true }),
    fs.mkdir(getUploadsDir(), { recursive: true }),
    fs.mkdir(getThumbnailsDir(), { recursive: true }),
    fs.mkdir(getFontsDir(), { recursive: true }),
    fs.mkdir(getRendersDir(), { recursive: true }),
    fs.mkdir(getTempDir(), { recursive: true }),
  ]);
}

export async function checkDiskSpace(minFreeBytes: number): Promise<{ ok: boolean; availableBytes: number }> {
  await ensureDataDirectories();
  const stats = await fs.statfs(getDataRoot());
  const availableBytes = Number(stats.bavail) * Number(stats.bsize);
  return {
    ok: availableBytes >= minFreeBytes,
    availableBytes,
  };
}

export async function cleanupStaleTempDirs(maxAgeHours = 12): Promise<number> {
  const tmpRoot = getTempDir();
  const entries = await fs.readdir(tmpRoot, { withFileTypes: true }).catch(() => []);
  const cutoff = Date.now() - maxAgeHours * 3600 * 1000;
  let removed = 0;

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const fullPath = path.join(tmpRoot, entry.name);
    const stat = await fs.stat(fullPath).catch(() => null);
    if (stat && stat.mtimeMs < cutoff) {
      await fs.rm(fullPath, { recursive: true, force: true }).catch(() => {});
      removed += 1;
    }
  }
  return removed;
}

export async function cleanupStaleRenderDirs(maxAgeHours = 72): Promise<number> {
  const rendersRoot = getRendersDir();
  const entries = await fs.readdir(rendersRoot, { withFileTypes: true }).catch(() => []);
  const cutoff = Date.now() - maxAgeHours * 3600 * 1000;
  let removed = 0;

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const fullPath = path.join(rendersRoot, entry.name);
    const stat = await fs.stat(fullPath).catch(() => null);
    if (stat && stat.mtimeMs < cutoff) {
      await fs.rm(fullPath, { recursive: true, force: true }).catch(() => {});
      removed += 1;
    }
  }
  return removed;
}

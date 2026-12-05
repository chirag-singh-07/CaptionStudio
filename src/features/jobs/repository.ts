import crypto from "node:crypto";
import { and, asc, desc, eq } from "drizzle-orm";
import { ensureDatabaseReady } from "@/lib/database/client";
import { jobs } from "@/lib/database/schema";
import type { JobRecord, JobStatus, JobType } from "@/types/job";

function mapRow(row: typeof jobs.$inferSelect): JobRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    type: row.type as JobType,
    status: row.status as JobStatus,
    progress: row.progress,
    stage: row.stage,
    message: row.message,
    error: row.error,
    payloadJson: row.payloadJson,
    resultJson: row.resultJson,
    outputPath: row.outputPath,
    etaSeconds: row.etaSeconds,
    attempts: row.attempts,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
  };
}

export async function createJob(input: {
  projectId: string;
  type: JobType;
  payload: unknown;
  message?: string;
}): Promise<JobRecord> {
  const db = await ensureDatabaseReady();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const row = {
    id,
    projectId: input.projectId,
    type: input.type,
    status: "queued" as const,
    progress: 0,
    stage: "queued",
    message: input.message ?? "Queued for processing",
    error: null,
    payloadJson: JSON.stringify(input.payload),
    resultJson: null,
    outputPath: null,
    etaSeconds: null,
    attempts: 0,
    createdAt: now,
    updatedAt: now,
    startedAt: null,
    completedAt: null,
  };

  await db.insert(jobs).values(row);
  return mapRow(row);
}

export async function getJobById(id: string): Promise<JobRecord | null> {
  const db = await ensureDatabaseReady();
  const rows = await db.select().from(jobs).where(eq(jobs.id, id)).limit(1);
  return rows.length ? mapRow(rows[0]) : null;
}

export async function listProjectJobs(projectId: string, type?: JobType): Promise<JobRecord[]> {
  const db = await ensureDatabaseReady();
  const where = type
    ? and(eq(jobs.projectId, projectId), eq(jobs.type, type))
    : eq(jobs.projectId, projectId);
  const rows = await db.select().from(jobs).where(where).orderBy(desc(jobs.createdAt)).limit(20);
  return rows.map(mapRow);
}

export async function claimNextQueuedJob(): Promise<JobRecord | null> {
  const db = await ensureDatabaseReady();
  const queued = await db
    .select()
    .from(jobs)
    .where(eq(jobs.status, "queued"))
    .orderBy(asc(jobs.createdAt))
    .limit(1);

  if (!queued.length) return null;
  const candidate = queued[0];
  const now = new Date().toISOString();

  await db
    .update(jobs)
    .set({
      status: "processing",
      stage: "starting",
      progress: 2,
      attempts: candidate.attempts + 1,
      startedAt: now,
      updatedAt: now,
      error: null,
    })
    .where(and(eq(jobs.id, candidate.id), eq(jobs.status, "queued")));

  return getJobById(candidate.id);
}

export async function updateJobProgress(
  id: string,
  update: {
    progress?: number;
    stage?: string;
    message?: string;
    etaSeconds?: number | null;
  }
): Promise<void> {
  const db = await ensureDatabaseReady();
  const now = new Date().toISOString();
  await db
    .update(jobs)
    .set({
      ...(update.progress !== undefined ? { progress: Math.max(0, Math.min(100, Math.round(update.progress))) } : {}),
      ...(update.stage !== undefined ? { stage: update.stage } : {}),
      ...(update.message !== undefined ? { message: update.message } : {}),
      ...(update.etaSeconds !== undefined ? { etaSeconds: update.etaSeconds } : {}),
      updatedAt: now,
    })
    .where(eq(jobs.id, id));
}

export async function completeJob(
  id: string,
  result: { resultJson?: string; outputPath?: string; message?: string }
): Promise<void> {
  const db = await ensureDatabaseReady();
  const now = new Date().toISOString();
  await db
    .update(jobs)
    .set({
      status: "completed",
      progress: 100,
      stage: "completed",
      message: result.message ?? "Completed",
      resultJson: result.resultJson ?? null,
      outputPath: result.outputPath ?? null,
      etaSeconds: 0,
      completedAt: now,
      updatedAt: now,
    })
    .where(eq(jobs.id, id));
}

export async function failJob(id: string, errorMessage: string): Promise<void> {
  const db = await ensureDatabaseReady();
  const now = new Date().toISOString();
  await db
    .update(jobs)
    .set({
      status: "failed",
      stage: "failed",
      error: errorMessage,
      message: errorMessage,
      completedAt: now,
      updatedAt: now,
    })
    .where(eq(jobs.id, id));
}

export async function cancelJob(id: string): Promise<JobRecord | null> {
  const db = await ensureDatabaseReady();
  const existing = await getJobById(id);
  if (!existing) return null;
  if (existing.status === "completed" || existing.status === "cancelled") {
    return existing;
  }
  const now = new Date().toISOString();
  await db
    .update(jobs)
    .set({
      status: "cancelled",
      stage: "cancelled",
      message: "Cancelled by user",
      completedAt: now,
      updatedAt: now,
    })
    .where(eq(jobs.id, id));
  return getJobById(id);
}

export async function retryJob(id: string): Promise<JobRecord | null> {
  const db = await ensureDatabaseReady();
  const existing = await getJobById(id);
  if (!existing) return null;
  const now = new Date().toISOString();
  await db
    .update(jobs)
    .set({
      status: "queued",
      progress: 0,
      stage: "queued",
      message: "Retrying job",
      error: null,
      etaSeconds: null,
      startedAt: null,
      completedAt: null,
      updatedAt: now,
    })
    .where(eq(jobs.id, id));
  return getJobById(id);
}

export async function resetInterruptedProcessingJobs(): Promise<void> {
  const db = await ensureDatabaseReady();
  const now = new Date().toISOString();
  await db
    .update(jobs)
    .set({
      status: "failed",
      stage: "interrupted",
      error: "Worker restarted while job was in progress. Click Retry to run again.",
      message: "Interrupted by worker restart",
      updatedAt: now,
    })
    .where(eq(jobs.status, "processing"));
}

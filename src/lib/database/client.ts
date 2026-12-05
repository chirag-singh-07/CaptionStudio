import fs from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";
import { getDataRoot } from "../storage/paths";

declare global {
  // eslint-disable-next-line no-var
  var __captionStudioDb: LibSQLDatabase<typeof schema> | undefined;
  // eslint-disable-next-line no-var
  var __captionStudioClient: Client | undefined;
  // eslint-disable-next-line no-var
  var __captionStudioDbReady: Promise<void> | undefined;
}

function getDbUrl(): string {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  const dbPath = path.join(getDataRoot(), "caption-studio.db");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  return `file:${dbPath.replace(/\\/g, "/")}`;
}

export function getLibsqlClient(): Client {
  if (!globalThis.__captionStudioClient) {
    globalThis.__captionStudioClient = createClient({
      url: getDbUrl(),
    });
  }
  return globalThis.__captionStudioClient;
}

export function getDb(): LibSQLDatabase<typeof schema> {
  if (!globalThis.__captionStudioDb) {
    globalThis.__captionStudioDb = drizzle(getLibsqlClient(), { schema });
  }
  return globalThis.__captionStudioDb;
}

export async function ensureDatabaseReady(): Promise<LibSQLDatabase<typeof schema>> {
  const client = getLibsqlClient();
  if (!globalThis.__captionStudioDbReady) {
    globalThis.__captionStudioDbReady = (async () => {
      await client.execute("PRAGMA journal_mode = WAL;");
      await client.execute("PRAGMA foreign_keys = ON;");
      await client.execute("PRAGMA busy_timeout = 5000;");

      await client.execute(`
        CREATE TABLE IF NOT EXISTS projects (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          aspect_ratio TEXT NOT NULL DEFAULT '9:16',
          language TEXT NOT NULL DEFAULT 'auto',
          detected_language TEXT,
          video_json TEXT,
          style_settings_json TEXT NOT NULL,
          captions_json TEXT NOT NULL DEFAULT '[]',
          timeline_zoom REAL NOT NULL DEFAULT 60,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);

      await client.execute(`
        CREATE TABLE IF NOT EXISTS jobs (
          id TEXT PRIMARY KEY NOT NULL,
          project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
          type TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'queued',
          progress INTEGER NOT NULL DEFAULT 0,
          stage TEXT NOT NULL DEFAULT 'queued',
          message TEXT,
          error TEXT,
          payload_json TEXT NOT NULL,
          result_json TEXT,
          output_path TEXT,
          eta_seconds REAL,
          attempts INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          started_at TEXT,
          completed_at TEXT
        );
      `);

      await client.execute(
        "CREATE INDEX IF NOT EXISTS idx_jobs_project_status ON jobs(project_id, status);"
      );
      await client.execute(
        "CREATE INDEX IF NOT EXISTS idx_jobs_status_created ON jobs(status, created_at);"
      );
    })();
  }
  await globalThis.__captionStudioDbReady;
  return getDb();
}

import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  aspectRatio: text("aspect_ratio").notNull().default("9:16"),
  language: text("language").notNull().default("auto"),
  detectedLanguage: text("detected_language"),
  videoJson: text("video_json"),
  styleSettingsJson: text("style_settings_json").notNull(),
  captionsJson: text("captions_json").notNull().default("[]"),
  timelineZoom: real("timeline_zoom").notNull().default(60),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const jobs = sqliteTable("jobs", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  type: text("type").notNull(), // 'transcription' | 'render'
  status: text("status").notNull().default("queued"), // 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled'
  progress: integer("progress").notNull().default(0),
  stage: text("stage").notNull().default("queued"),
  message: text("message"),
  error: text("error"),
  payloadJson: text("payload_json").notNull(),
  resultJson: text("result_json"),
  outputPath: text("output_path"),
  etaSeconds: real("eta_seconds"),
  attempts: integer("attempts").notNull().default(0),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  startedAt: text("started_at"),
  completedAt: text("completed_at"),
});

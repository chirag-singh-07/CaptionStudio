import { z } from "zod";

export const animationPresetSchema = z.enum([
  "none",
  "word-pop",
  "bounce",
  "fade-in",
  "slide-up",
  "slide-left",
  "zoom-in",
  "typewriter",
  "glitch",
  "karaoke-highlight",
  "scale-pop",
  "blur-reveal",
  "elastic-bounce",
  "wipe-reveal",
  "neon-flicker",
  "smooth-word-reveal",
  "word-by-word-highlight",
  "spring",
  "minimal-fade",
  "punchy-creator",
  "cinematic-reveal",
]);

export const stylePresetSchema = z.enum([
  "bold-pop",
  "clean-minimal",
  "neon-glow",
  "typewriter",
  "soft-shadow",
  "highlight",
  "gradient",
  "retro",
  "glass",
  "bubble",
  "creator-style",
  "podcast-style",
  "cinematic",
  "gaming-style",
  "viral-shorts",
  "minimal-white",
  "yellow-creator",
  "documentary",
]);

export const aspectRatioSchema = z.enum(["original", "16:9", "9:16", "1:1"]);
export const languageSchema = z.enum(["auto", "en", "hinglish", "gu"]);

export const wordTimingSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  start: z.number().min(0),
  end: z.number().min(0),
  confidence: z.number().min(0).max(1).optional(),
});

export const captionPositionSchema = z.object({
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  offsetX: z.number().min(-500).max(500).default(0),
  offsetY: z.number().min(-500).max(500).default(0),
});

export const animationConfigSchema = z.object({
  preset: animationPresetSchema,
  duration: z.number().min(0.05).max(3).default(0.32),
  speed: z.number().min(0.25).max(3).default(1),
  intensity: z.number().min(0.1).max(2.5).default(1),
  delay: z.number().min(0).max(1).default(0),
  easing: z.enum(["linear", "ease-out", "ease-in-out", "spring", "bounce"]).default("spring"),
  direction: z.enum(["up", "down", "left", "right"]).default("up"),
});

export const captionTypographySchema = z.object({
  fontFamily: z.string().min(1).max(200),
  customFontName: z.string().max(120).optional(),
  customFontUrl: z.string().max(500).optional(),
  fontSize: z.number().min(12).max(160),
  fontWeight: z.number().min(100).max(950),
  italic: z.boolean(),
  uppercase: z.boolean(),
  textColor: z.string().min(3).max(40),
  highlightColor: z.string().min(3).max(40),
  inactiveTextColor: z.string().min(3).max(40),
  backgroundColor: z.string().min(3).max(40),
  backgroundOpacity: z.number().min(0).max(1),
  highlightBgColor: z.string().min(3).max(40),
  highlightBgOpacity: z.number().min(0).max(1),
  activeWordScale: z.number().min(1).max(1.5),
  outlineWidth: z.number().min(0).max(12),
  outlineColor: z.string().min(3).max(40),
  shadowBlur: z.number().min(0).max(40),
  shadowColor: z.string().min(3).max(40),
  shadowOffsetY: z.number().min(-20).max(30),
  borderRadius: z.number().min(0).max(48),
  letterSpacing: z.number().min(-5).max(20),
  lineHeight: z.number().min(0.8).max(2.2),
  textAlign: z.enum(["left", "center", "right"]),
  maxLineWidth: z.number().min(30).max(98),
  paddingX: z.number().min(0).max(48),
  paddingY: z.number().min(0).max(32),
});

export const captionItemSchema = z.object({
  id: z.string().min(1),
  start: z.number().min(0),
  end: z.number().min(0),
  text: z.string(),
  words: z.array(wordTimingSchema),
  animation: animationPresetSchema,
  animationConfig: animationConfigSchema.partial().optional(),
  stylePreset: stylePresetSchema.optional(),
  typography: captionTypographySchema.partial().optional(),
  position: captionPositionSchema,
  highlightEnabled: z.boolean().optional(),
});

export const projectStyleSettingsSchema = z.object({
  preset: stylePresetSchema,
  typography: captionTypographySchema,
  animation: animationConfigSchema,
  defaultPosition: captionPositionSchema,
  karaokeEnabled: z.boolean(),
  showCaptions: z.boolean(),
});

export const createProjectSchema = z.object({
  name: z.string().trim().min(1, "Project name is required").max(120),
  aspectRatio: aspectRatioSchema.optional().default("9:16"),
  language: languageSchema.optional().default("auto"),
});

export const updateProjectSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  aspectRatio: aspectRatioSchema.optional(),
  language: languageSchema.optional(),
  detectedLanguage: z.string().max(40).nullable().optional(),
  styleSettings: projectStyleSettingsSchema.optional(),
  captions: z.array(captionItemSchema).optional(),
  timelineZoom: z.number().min(5).max(300).optional(),
});

export const startTranscriptionSchema = z.object({
  language: languageSchema.default("auto"),
  maxWordsPerCaption: z.number().int().min(2).max(14).optional().default(6),
});

export const exportSettingsSchema = z.object({
  format: z.literal("mp4").default("mp4"),
  resolution: z.enum(["original", "1080p", "720p"]).default("1080p"),
  aspectRatio: aspectRatioSchema.default("original"),
  fps: z.union([z.literal(24), z.literal(30), z.literal(60)]).default(30),
  quality: z.enum(["standard", "high", "ultra"]).default("high"),
  filename: z.string().trim().min(1).max(120).default("caption-studio-export"),
  preserveAudio: z.boolean().default(true),
  showCaptions: z.boolean().default(true),
});

export const importProjectSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  aspectRatio: aspectRatioSchema.optional(),
  language: languageSchema.optional(),
  styleSettings: projectStyleSettingsSchema.optional(),
  captions: z.array(captionItemSchema).default([]),
  timelineZoom: z.number().min(5).max(300).optional(),
});

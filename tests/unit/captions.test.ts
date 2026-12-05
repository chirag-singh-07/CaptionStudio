import { describe, expect, it } from "vitest";
import { ANIMATION_CATALOG, evaluateContainerMotion } from "@/features/animations/catalog";
import { captionsToSrt, captionsToVtt, projectToBackupJson } from "@/features/captions/exporters";
import {
  createCaption,
  mergeTwoCaptions,
  normalizeCaptionsOrderAndOverlaps,
  splitCaptionAtWord,
  syncWordsToCaptionText,
} from "@/features/captions/operations";
import {
  createDefaultStyleSettings,
  DEFAULT_ANIMATION_CONFIG,
  getPresetTypography,
  STYLE_PRESETS,
} from "@/features/captions/presets";
import { computeOutputDimensions } from "@/features/rendering/dimensions";
import type { ProjectData } from "@/types/project";

describe("Caption presets and animation library", () => {
  it("provides all 18 required style presets", () => {
    expect(STYLE_PRESETS.length).toBe(18);
    for (const preset of STYLE_PRESETS) {
      const typo = getPresetTypography(preset.id);
      expect(typo.fontSize).toBeGreaterThan(0);
      expect(typo.fontFamily).toContain("Noto Sans Gujarati");
    }
  });

  it("provides all 20 named animations plus none and evaluates deterministically", () => {
    const nonNone = ANIMATION_CATALOG.filter((a) => a.id !== "none");
    expect(nonNone.length).toBe(20);

    for (const entry of ANIMATION_CATALOG) {
      const m0 = evaluateContainerMotion(0, 2.0, {
        ...DEFAULT_ANIMATION_CONFIG,
        preset: entry.id,
      });
      const mMid = evaluateContainerMotion(0.15, 2.0, {
        ...DEFAULT_ANIMATION_CONFIG,
        preset: entry.id,
      });
      const mEnd = evaluateContainerMotion(1.8, 2.0, {
        ...DEFAULT_ANIMATION_CONFIG,
        preset: entry.id,
      });

      expect(Number.isFinite(m0.opacity)).toBe(true);
      expect(Number.isFinite(mMid.scale)).toBe(true);
      expect(Number.isFinite(mEnd.translateY)).toBe(true);
    }
  });
});

describe("Caption editing operations and exports", () => {
  it("creates, edits, splits, merges, and normalizes captions without invalid overlaps", () => {
    const cap = createCaption({
      start: 1.0,
      end: 4.0,
      text: "Guys aaj hum amazing project banayenge",
    });

    expect(cap.words.length).toBe(6);
    expect(cap.words[0].start).toBe(1.0);
    expect(cap.words[cap.words.length - 1].end).toBe(4.0);

    const [first, second] = splitCaptionAtWord(cap, 3);
    expect(first.text).toBe("Guys aaj hum");
    expect(second.text).toBe("amazing project banayenge");
    expect(first.end).toBeLessThanOrEqual(second.start + 0.01);

    const merged = mergeTwoCaptions(first, second);
    expect(merged.text).toBe("Guys aaj hum amazing project banayenge");
    expect(merged.words.length).toBe(6);

    const editedWords = syncWordsToCaptionText(merged, "Guys aaj hum awesome project banayenge");
    expect(editedWords.length).toBe(6);
    expect(editedWords[3].text).toBe("awesome");
    expect(editedWords[3].start).toBe(merged.words[3].start);

    const normalized = normalizeCaptionsOrderAndOverlaps([
      { ...second, start: 2.0, end: 4.5 },
      { ...first, start: 1.0, end: 3.0 },
    ]);
    expect(normalized[0].end).toBeLessThanOrEqual(normalized[1].start);
  });

  it("exports valid SRT, VTT, and JSON with Gujarati Unicode intact", () => {
    const guCap = createCaption({
      start: 0.5,
      end: 3.25,
      text: "આજે આપણે એક નવો પ્રોજેક્ટ બનાવવાના છીએ.",
    });

    const srt = captionsToSrt([guCap]);
    expect(srt).toContain("00:00:00,500 --> 00:00:03,250");
    expect(srt).toContain("આજે આપણે એક નવો પ્રોજેક્ટ બનાવવાના છીએ.");

    const vtt = captionsToVtt([guCap]);
    expect(vtt.startsWith("WEBVTT")).toBe(true);
    expect(vtt).toContain("00:00:00.500 --> 00:00:03.250");

    const project: ProjectData = {
      id: "proj_1",
      name: "Gujarati Demo",
      aspectRatio: "9:16",
      language: "gu",
      detectedLanguage: "Gujarati",
      video: null,
      styleSettings: createDefaultStyleSettings("creator-style"),
      captions: [guCap],
      timelineZoom: 60,
      createdAt: "2026-12-05T00:00:00.000Z",
      updatedAt: "2026-12-05T00:00:00.000Z",
    };

    const json = JSON.parse(projectToBackupJson(project));
    expect(json.captions[0].text).toBe("આજે આપણે એક નવો પ્રોજેક્ટ બનાવવાના છીએ.");
  });

  it("computes even H.264 dimensions for all aspect ratios and resolutions", () => {
    const portrait1080 = computeOutputDimensions("9:16", "1080p", null);
    expect(portrait1080).toEqual({ width: 1080, height: 1920 });

    const landscape720 = computeOutputDimensions("16:9", "720p", null);
    expect(landscape720).toEqual({ width: 1280, height: 720 });

    const square1080 = computeOutputDimensions("1:1", "1080p", null);
    expect(square1080).toEqual({ width: 1080, height: 1080 });
  });
});

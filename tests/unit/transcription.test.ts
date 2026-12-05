import { describe, expect, it } from "vitest";
import {
  alignTokensBySpeechWeights,
  alignTokensToTimedWords,
} from "@/features/transcription/alignment";
import {
  getTranscriptionPrompt,
  mapLanguageLabel,
  normalizeTranscriptForLanguage,
  transliterateDevanagariToRoman,
} from "@/features/transcription/language";
import { resolveTranscriptionBackend } from "@/features/transcription/config";
import { segmentWordsIntoCaptions } from "@/features/transcription/pipeline";

describe("Language-aware Hinglish and Gujarati transcription helpers", () => {
  it("transliterates fallback Devanagari while preserving English words in Hinglish mode", () => {
    const mixed = "Guys आज हम एक amazing project बनाने वाले हैं.";
    const roman = normalizeTranscriptForLanguage(mixed, "hinglish");
    expect(roman).not.toMatch(/[\u0900-\u097F]/);
    expect(roman).toContain("Guys");
    expect(roman).toContain("amazing project");
  });

  it("preserves Gujarati Unicode script and natural English terms in Gujarati mode", () => {
    const gu = "આજે આપણે એક નવો AI project બનાવવાના છીએ.";
    const normalized = normalizeTranscriptForLanguage(gu, "gu");
    expect(normalized).toContain("આજે આપણે");
    expect(normalized).toContain("AI project");
  });

  it("builds distinct prompts for English, Hinglish, Gujarati, and Auto Detect", () => {
    expect(getTranscriptionPrompt("hinglish")).toContain("Roman script");
    expect(getTranscriptionPrompt("gu")).toContain("Gujarati Unicode");
    expect(getTranscriptionPrompt("en")).toContain("spoken English");
    expect(getTranscriptionPrompt("auto")).toContain("original spoken language");
    expect(mapLanguageLabel("hindi", "hinglish")).toBe("Hinglish");
    expect(mapLanguageLabel("gujarati", "auto")).toBe("Gujarati");
  });

  it("aligns refined transcript words onto acoustic word timestamps non-uniformly", () => {
    const timed = [
      { word: "Guys", start: 0.2, end: 0.55 },
      { word: "aaj", start: 0.6, end: 0.85 },
      { word: "hum", start: 0.9, end: 1.15 },
      { word: "amazing", start: 1.3, end: 1.9 },
      { word: "project", start: 1.95, end: 2.5 },
    ];
    const aligned = alignTokensToTimedWords(
      "Guys aaj hum ek amazing project",
      timed,
      0,
      2.6
    );
    expect(aligned.length).toBe(6);
    expect(aligned[0].start).toBeCloseTo(0.2, 1);
    expect(aligned[4].start).toBeCloseTo(1.3, 1);
    expect(aligned[5].end).toBeCloseTo(2.5, 1);
    // Ensure durations are not equal naive splits
    const d0 = aligned[0].end - aligned[0].start;
    const d4 = aligned[4].end - aligned[4].start;
    expect(d4).toBeGreaterThan(d0);
  });

  it("weights fallback speech timing by syllable/grapheme length rather than equal division", () => {
    const weighted = alignTokensBySpeechWeights(["Hi", "extraordinary"], 0, 2);
    const durShort = weighted[0].end - weighted[0].start;
    const durLong = weighted[1].end - weighted[1].start;
    expect(durLong).toBeGreaterThan(durShort * 2);
  });

  it("segments aligned words into natural creator captions respecting punctuation and pauses", () => {
    const words = alignTokensBySpeechWeights(
      ["Welcome", "to", "Caption", "Studio.", "Let's", "start", "editing", "today."],
      0,
      4.5
    );
    const caps = segmentWordsIntoCaptions({ words, maxWordsPerCaption: 6 });
    expect(caps.length).toBe(2);
    expect(caps[0].text).toBe("Welcome to Caption Studio.");
    expect(caps[1].text).toBe("Let's start editing today.");
  });

  it("handles transliterateDevanagariToRoman cleanly", () => {
    expect(transliterateDevanagariToRoman("नमस्ते")).toMatch(/namast/i);
  });

  it("auto-detects NVIDIA vs OpenAI backend from env keys", () => {
    const origOpenAi = process.env.OPENAI_API_KEY;
    const origNvidia = process.env.NVIDIA_API_KEY;
    const origForced = process.env.TRANSCRIPTION_PROVIDER;

    try {
      delete process.env.TRANSCRIPTION_PROVIDER;
      delete process.env.NVIDIA_API_KEY;
      process.env.OPENAI_API_KEY = "nvapi-test-key";
      expect(resolveTranscriptionBackend().provider).toBe("nvidia");

      process.env.OPENAI_API_KEY = "sk-test-key";
      expect(resolveTranscriptionBackend().provider).toBe("openai");

      process.env.NVIDIA_API_KEY = "nvapi-explicit";
      expect(resolveTranscriptionBackend().provider).toBe("nvidia");

      process.env.TRANSCRIPTION_PROVIDER = "openai";
      expect(resolveTranscriptionBackend().provider).toBe("openai");
    } finally {
      if (origOpenAi === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = origOpenAi;
      if (origNvidia === undefined) delete process.env.NVIDIA_API_KEY;
      else process.env.NVIDIA_API_KEY = origNvidia;
      if (origForced === undefined) delete process.env.TRANSCRIPTION_PROVIDER;
      else process.env.TRANSCRIPTION_PROVIDER = origForced;
    }
  });
});

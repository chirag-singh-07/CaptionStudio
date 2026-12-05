import path from "node:path";
import fs from "node:fs/promises";
import {
  detectSpeechIslands,
  extractAudioChunks,
  extractCleanAudioWav,
  sliceAudioWav,
} from "@/lib/ffmpeg/ffmpeg";
import { probeAudioDuration } from "@/lib/ffmpeg/ffprobe";
import { createCaption, roundTime } from "@/features/captions/operations";
import type { AnimationPresetId, CaptionItem, CaptionPosition, WordTiming } from "@/types/caption";
import type { TranscriptionLanguage } from "@/types/project";
import { alignTokensToAudioEnergy, alignTokensToTimedWords } from "./alignment";
import { createTranscriptionProvider } from "./config";
import { mapLanguageLabel, normalizeTranscriptForLanguage } from "./language";
import type { TranscriptionPipelineResult, TranscriptionProgressEvent, TranscriptionProvider } from "./types";

export interface SegmentCaptionsOptions {
  words: WordTiming[];
  maxWordsPerCaption?: number;
  maxCharsPerCaption?: number;
  maxGapSeconds?: number;
  defaultAnimation?: AnimationPresetId;
  defaultPosition?: CaptionPosition;
}

/**
 * Stage 6 & 7: Caption segmentation & formatting.
 * Splits aligned words into natural creator-paced caption blocks respecting punctuation and speech pauses.
 */
export function segmentWordsIntoCaptions(options: SegmentCaptionsOptions): CaptionItem[] {
  const {
    words,
    maxWordsPerCaption = 6,
    maxCharsPerCaption = 38,
    maxGapSeconds = 0.65,
    defaultAnimation = "word-pop",
    defaultPosition,
  } = options;

  if (!words.length) return [];

  const captions: CaptionItem[] = [];
  let bucket: WordTiming[] = [];

  const flush = () => {
    if (!bucket.length) return;
    const text = bucket.map((w) => w.text).join(" ").trim();
    if (text) {
      const start = roundTime(bucket[0].start);
      const end = roundTime(Math.max(start + 0.25, bucket[bucket.length - 1].end));
      captions.push(
        createCaption({
          start,
          end,
          text,
          words: bucket,
          animation: defaultAnimation,
          position: defaultPosition,
        })
      );
    }
    bucket = [];
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const prev = bucket[bucket.length - 1];

    if (prev && word.start - prev.end > maxGapSeconds) {
      flush();
    }

    bucket.push(word);

    const currentText = bucket.map((w) => w.text).join(" ");
    const endsSentence = /[.!?।]$/.test(word.text);
    const endsClause = /[,;:]$/.test(word.text) && bucket.length >= 3;
    const onlyOneWordBeforeGap =
      i + 1 < words.length &&
      (i + 2 === words.length || words[i + 2].start - words[i + 1].end > maxGapSeconds);

    if (
      endsSentence ||
      endsClause ||
      ((bucket.length >= maxWordsPerCaption || currentText.length >= maxCharsPerCaption) &&
        !onlyOneWordBeforeGap) ||
      bucket.length >= maxWordsPerCaption + 2
    ) {
      flush();
    }
  }

  flush();
  return captions;
}

export async function runTranscriptionPipeline(params: {
  videoPath: string;
  workingDir: string;
  language: TranscriptionLanguage;
  maxWordsPerCaption?: number;
  defaultAnimation?: AnimationPresetId;
  defaultPosition?: CaptionPosition;
  provider?: TranscriptionProvider;
  signal?: AbortSignal;
  onProgress?: (event: TranscriptionProgressEvent) => Promise<void> | void;
}): Promise<TranscriptionPipelineResult> {
  const provider = params.provider ?? createTranscriptionProvider();
  const audioDir = path.join(params.workingDir, "audio");
  await fs.mkdir(audioDir, { recursive: true });

  await params.onProgress?.({
    stage: "extracting_audio",
    progress: 10,
    message: "Extracting and preprocessing audio track...",
  });

  const allWords: WordTiming[] = [];
  const chunkTexts: string[] = [];
  let detectedRawLanguage: string | undefined;

  if (provider.preferSpeechIslandSegmentation) {
    const fullWavPath = path.join(audioDir, "full-audio.wav");
    await extractCleanAudioWav(params.videoPath, fullWavPath, params.signal);
    const totalDuration = Math.max(0.5, await probeAudioDuration(fullWavPath));

    await params.onProgress?.({
      stage: "preprocessing",
      progress: 18,
      message: "Detecting speech segments and pauses...",
    });

    const islands = await detectSpeechIslands(fullWavPath, totalDuration, {
      minSilenceSec: 0.35,
      maxIslandSec: 18,
      paddingSec: 0.1,
      signal: params.signal,
    });

    for (let idx = 0; idx < islands.length; idx++) {
      if (params.signal?.aborted) {
        throw new Error("Transcription cancelled.");
      }
      const island = islands[idx];
      const islandWav = path.join(audioDir, `island-${String(idx).padStart(3, "0")}.wav`);
      await sliceAudioWav(fullWavPath, islandWav, island.start, island.end, params.signal);

      await params.onProgress?.({
        stage: idx === 0 && params.language === "auto" ? "detecting_language" : "transcribing",
        progress: Math.min(82, 22 + Math.round((idx / islands.length) * 60)),
        message: `Transcribing speech segment ${idx + 1} of ${islands.length}...`,
      });

      const prevContext = chunkTexts.length ? chunkTexts[chunkTexts.length - 1] : undefined;
      const raw = await provider.transcribeChunk({
        audioPath: islandWav,
        language: params.language,
        promptContext: prevContext,
        signal: params.signal,
      });
      await fs.unlink(islandWav).catch(() => {});

      if (!detectedRawLanguage && raw.detectedLanguage) {
        detectedRawLanguage = raw.detectedLanguage;
      }

      const normalized = normalizeTranscriptForLanguage(raw.text, params.language, raw.detectedLanguage);
      if (!normalized) continue;
      chunkTexts.push(normalized);

      if (raw.words.length > 0) {
        const islandWords = alignTokensToTimedWords(
          normalized,
          raw.words,
          0,
          island.end - island.start
        );
        for (const w of islandWords) {
          allWords.push({
            ...w,
            start: roundTime(w.start + island.start),
            end: roundTime(w.end + island.start),
          });
        }
      } else {
        const tokens = normalized.split(/\s+/).filter(Boolean);
        const aligned = await alignTokensToAudioEnergy(
          fullWavPath,
          tokens,
          island.start,
          island.end
        );
        allWords.push(...aligned);
      }
    }
  } else {
    const chunkFormat = provider.preferredChunkFormat ?? "mp3";
    const chunkSeconds = provider.preferredChunkSeconds ?? (chunkFormat === "wav" ? 25 : 600);

    const chunkFiles = await extractAudioChunks({
      videoPath: params.videoPath,
      outputDir: audioDir,
      format: chunkFormat,
      segmentDurationSeconds: chunkSeconds,
      signal: params.signal,
    });

    let offsetSeconds = 0;

    for (let idx = 0; idx < chunkFiles.length; idx++) {
      if (params.signal?.aborted) {
        throw new Error("Transcription cancelled.");
      }

      const chunkPath = chunkFiles[idx];
      const probedDuration = await probeAudioDuration(chunkPath).catch(() => 0);
      const chunkDuration = probedDuration > 0 ? probedDuration : 600;

      await params.onProgress?.({
        stage: idx === 0 && params.language === "auto" ? "detecting_language" : "transcribing",
        progress: Math.min(75, 20 + Math.round((idx / chunkFiles.length) * 55)),
        message:
          chunkFiles.length > 1
            ? `Transcribing audio chunk ${idx + 1} of ${chunkFiles.length}...`
            : "Transcribing speech with AI...",
      });

      const prevContext = chunkTexts.length ? chunkTexts[chunkTexts.length - 1] : undefined;
      const raw = await provider.transcribeChunk({
        audioPath: chunkPath,
        language: params.language,
        promptContext: prevContext,
        signal: params.signal,
      });

      if (!detectedRawLanguage && raw.detectedLanguage) {
        detectedRawLanguage = raw.detectedLanguage;
      }

      const normalized = normalizeTranscriptForLanguage(raw.text, params.language, raw.detectedLanguage);
      if (!normalized) {
        offsetSeconds += chunkDuration;
        continue;
      }
      chunkTexts.push(normalized);

      await params.onProgress?.({
        stage: "aligning_words",
        progress: Math.min(86, 28 + Math.round(((idx + 0.7) / chunkFiles.length) * 55)),
        message: "Aligning word-level timestamps...",
      });

      let chunkWords: WordTiming[];
      if (raw.words.length > 0) {
        chunkWords = alignTokensToTimedWords(normalized, raw.words, 0, chunkDuration);
      } else if (raw.segments.length > 0) {
        chunkWords = [];
        for (const seg of raw.segments) {
          const segText = normalizeTranscriptForLanguage(seg.text, params.language, raw.detectedLanguage);
          const segTokens = segText.split(/\s+/).filter(Boolean);
          if (!segTokens.length) continue;
          const alignedSegWords = await alignTokensToAudioEnergy(
            chunkPath,
            segTokens,
            seg.start,
            seg.end
          );
          chunkWords.push(...alignedSegWords);
        }
      } else {
        const tokens = normalized.split(/\s+/).filter(Boolean);
        chunkWords = await alignTokensToAudioEnergy(chunkPath, tokens, 0, chunkDuration);
      }

      for (const w of chunkWords) {
        allWords.push({
          ...w,
          start: roundTime(w.start + offsetSeconds),
          end: roundTime(w.end + offsetSeconds),
        });
      }

      offsetSeconds += chunkDuration;
    }
  }

  await params.onProgress?.({
    stage: "segmenting",
    progress: 92,
    message: "Segmenting captions and formatting timing...",
  });

  const captions = segmentWordsIntoCaptions({
    words: allWords,
    maxWordsPerCaption: params.maxWordsPerCaption ?? 6,
    defaultAnimation: params.defaultAnimation ?? "word-pop",
    defaultPosition: params.defaultPosition,
  });

  await params.onProgress?.({
    stage: "formatting",
    progress: 98,
    message: `Generated ${captions.length} timed captions.`,
  });

  await fs.rm(audioDir, { recursive: true, force: true }).catch(() => {});

  return {
    captions,
    detectedLanguage: mapLanguageLabel(detectedRawLanguage, params.language),
    rawText: chunkTexts.join(" ").trim(),
    wordCount: allWords.length,
  };
}

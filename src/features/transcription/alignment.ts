import { spawn } from "node:child_process";
import { getFfmpegBinary } from "@/lib/ffmpeg/binary";
import { makeId, roundTime } from "@/features/captions/operations";
import type { WordTiming } from "@/types/caption";
import type { RawTimedWord } from "./types";

function normalizeTokenForMatch(token: string): string {
  return token
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function tokenSimilarity(a: string, b: string): number {
  const na = normalizeTokenForMatch(a);
  const nb = normalizeTokenForMatch(b);
  if (!na && !nb) return 1;
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) return 0.75;

  // Bigram Dice similarity
  if (na.length < 2 || nb.length < 2) return na[0] === nb[0] ? 0.5 : 0;
  const bigramsA = new Set<string>();
  for (let i = 0; i < na.length - 1; i++) bigramsA.add(na.slice(i, i + 2));
  let overlap = 0;
  for (let i = 0; i < nb.length - 1; i++) {
    if (bigramsA.has(nb.slice(i, i + 2))) overlap++;
  }
  return (2 * overlap) / (na.length - 1 + nb.length - 1);
}

/**
 * Aligns refined transcript tokens (e.g. from gpt-4o-transcribe in English/Hinglish/Gujarati)
 * onto acoustic word timestamps (e.g. from whisper-1 verbose_json) using Dynamic Programming.
 * Preserves true acoustic timing rather than dividing durations equally.
 */
export function alignTokensToTimedWords(
  targetText: string,
  timedWords: RawTimedWord[],
  fallbackStart: number,
  fallbackEnd: number
): WordTiming[] {
  const tokens = targetText.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];

  if (!timedWords.length) {
    return alignTokensBySpeechWeights(tokens, fallbackStart, fallbackEnd);
  }

  const n = tokens.length;
  const m = timedWords.length;

  // Simple monotonic alignment when counts match closely or DP matrix for general mismatch
  const dp: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  const trace: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  const gapPenalty = -0.25;

  for (let i = 1; i <= n; i++) {
    dp[i][0] = i * gapPenalty;
    trace[i][0] = 1; // up (target word unaligned)
  }
  for (let j = 1; j <= m; j++) {
    dp[0][j] = j * gapPenalty;
    trace[0][j] = 2; // left (timed word skipped)
  }

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const matchScore = dp[i - 1][j - 1] + (tokenSimilarity(tokens[i - 1], timedWords[j - 1].word) * 2 - 0.5);
      const upScore = dp[i - 1][j] + gapPenalty;
      const leftScore = dp[i][j - 1] + gapPenalty;

      if (matchScore >= upScore && matchScore >= leftScore) {
        dp[i][j] = matchScore;
        trace[i][j] = 0; // diag
      } else if (upScore >= leftScore) {
        dp[i][j] = upScore;
        trace[i][j] = 1;
      } else {
        dp[i][j] = leftScore;
        trace[i][j] = 2;
      }
    }
  }

  const matched: Array<RawTimedWord | null> = Array(n).fill(null);
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && trace[i][j] === 0) {
      matched[i - 1] = timedWords[j - 1];
      i--;
      j--;
    } else if (i > 0 && (j === 0 || trace[i][j] === 1)) {
      i--;
    } else {
      j--;
    }
  }

  // Fill any unmatched gaps using neighboring acoustic boundaries and phonetic/grapheme weights
  const result: WordTiming[] = [];
  let idx = 0;
  while (idx < n) {
    if (matched[idx]) {
      const tw = matched[idx]!;
      const start = roundTime(Math.max(fallbackStart, tw.start));
      const end = roundTime(Math.max(start + 0.05, tw.end));
      result.push({
        id: makeId("w"),
        text: tokens[idx],
        start,
        end,
        confidence: 0.92,
      });
      idx++;
    } else {
      let gapEndIdx = idx;
      while (gapEndIdx < n && !matched[gapEndIdx]) gapEndIdx++;

      const prevEnd = idx > 0 ? result[idx - 1].end : fallbackStart;
      const nextStart =
        gapEndIdx < n && matched[gapEndIdx]
          ? Math.max(prevEnd + 0.06, matched[gapEndIdx]!.start)
          : Math.max(prevEnd + 0.1 * (gapEndIdx - idx), fallbackEnd);

      const gapTokens = tokens.slice(idx, gapEndIdx);
      const interpolated = alignTokensBySpeechWeights(gapTokens, prevEnd, nextStart);
      result.push(...interpolated);
      idx = gapEndIdx;
    }
  }

  return enforceMonotonicWordTimings(result, fallbackStart, fallbackEnd);
}

function estimateGraphemeSpeechWeight(word: string): number {
  const clean = word.replace(/[^\p{L}\p{N}]/gu, "");
  if (!clean) return 1;
  // Count vowel clusters / syllables roughly for Latin & Gujarati
  const vowelClusters = clean.match(/[aeiouy]+|[\u0A85-\u0A94\u0ABE-\u0ACC]+/gi);
  const syllables = vowelClusters ? vowelClusters.length : Math.ceil(clean.length / 2.5);
  // Add trailing punctuation pause weight
  const pauseWeight = /[.,!?;:।]$/.test(word) ? 1.35 : 0;
  return Math.max(1, syllables * 1.4 + clean.length * 0.35 + pauseWeight);
}

export function alignTokensBySpeechWeights(
  tokens: string[],
  startSec: number,
  endSec: number
): WordTiming[] {
  if (!tokens.length) return [];
  const safeStart = roundTime(startSec);
  const safeEnd = roundTime(Math.max(safeStart + 0.08 * tokens.length, endSec));
  const totalDur = safeEnd - safeStart;
  const weights = tokens.map(estimateGraphemeSpeechWeight);
  const sum = weights.reduce((a, b) => a + b, 0) || tokens.length;

  let cursor = safeStart;
  return tokens.map((token, idx) => {
    const share = (totalDur * weights[idx]) / sum;
    const wStart = roundTime(cursor);
    const wEnd = idx === tokens.length - 1 ? safeEnd : roundTime(cursor + share);
    cursor += share;
    return {
      id: makeId("w"),
      text: token,
      start: wStart,
      end: Math.max(wStart + 0.04, wEnd),
      confidence: 0.72,
    };
  });
}

/**
 * Acoustic-energy forced alignment fallback using FFmpeg 16kHz PCM amplitude envelope.
 * Detects active speech islands when native word timestamps are unavailable.
 */
export async function alignTokensToAudioEnergy(
  audioPath: string,
  tokens: string[],
  segmentStart: number,
  segmentEnd: number
): Promise<WordTiming[]> {
  if (!tokens.length) return [];
  const duration = Math.max(0.15, segmentEnd - segmentStart);

  try {
    const pcm = await extractPcmSegment(audioPath, segmentStart, duration);
    const sampleRate = 8000;
    const frameSamples = 160; // 20ms frames
    const frameCount = Math.floor(pcm.length / 2 / frameSamples);
    if (frameCount < 4) {
      return alignTokensBySpeechWeights(tokens, segmentStart, segmentEnd);
    }

    const energies: number[] = [];
    for (let f = 0; f < frameCount; f++) {
      let sumSq = 0;
      const offset = f * frameSamples * 2;
      for (let s = 0; s < frameSamples; s++) {
        const sample = pcm.readInt16LE(offset + s * 2) / 32768;
        sumSq += sample * sample;
      }
      energies.push(Math.sqrt(sumSq / frameSamples));
    }

    // Subtract adaptive noise floor (15th percentile) so background hum/music doesn't inflate pauses
    const sortedE = [...energies].sort((a, b) => a - b);
    const noiseFloor = sortedE[Math.floor(sortedE.length * 0.15)] * 1.15;
    const netEnergies = energies.map((e) => Math.max(0, e - noiseFloor));

    const maxE = Math.max(...netEnergies, 0.001);
    const threshold = maxE * 0.09;

    // Trim leading/trailing silence tightly to actual speech onset/offset
    let firstActive = 0;
    while (firstActive < netEnergies.length - 1 && netEnergies[firstActive] < threshold) {
      firstActive++;
    }
    let lastActive = netEnergies.length - 1;
    while (lastActive > firstActive && netEnergies[lastActive] < threshold) {
      lastActive--;
    }

    const frameDur = frameSamples / sampleRate;
    const activeStart = segmentStart + firstActive * frameDur;
    const activeEnd = Math.max(activeStart + 0.1, segmentStart + (lastActive + 1) * frameDur);

    // Weight timeline strictly by active speech energy; give silent pauses near-zero mass (0.002)
    // so word boundaries jump cleanly across intra-segment pauses instead of stretching across silence.
    const activeSlice = netEnergies.slice(firstActive, lastActive + 1);
    const cumulativeEnergy: number[] = [0];
    for (let k = 0; k < activeSlice.length; k++) {
      const normalized = activeSlice[k] / maxE;
      const weight = activeSlice[k] >= threshold ? Math.max(0.12, normalized) : 0.002;
      cumulativeEnergy.push(cumulativeEnergy[k] + weight);
    }
    const totalEnergyMass = cumulativeEnergy[cumulativeEnergy.length - 1] || 1;

    const weights = tokens.map(estimateGraphemeSpeechWeight);
    const totalWordWeight = weights.reduce((a, b) => a + b, 0) || tokens.length;

    let cumWeight = 0;
    let prevTime = roundTime(activeStart);
    const aligned: WordTiming[] = [];

    for (let i = 0; i < tokens.length; i++) {
      cumWeight += weights[i];
      const targetMass = (cumWeight / totalWordWeight) * totalEnergyMass;

      // Advance start past any intra-segment silence before this word begins
      let startFrame = Math.max(0, Math.floor((prevTime - activeStart) / frameDur));
      while (
        startFrame < activeSlice.length - 1 &&
        activeSlice[startFrame] < threshold
      ) {
        startFrame++;
      }
      const wordStart =
        i === 0
          ? roundTime(activeStart)
          : roundTime(Math.max(prevTime, activeStart + startFrame * frameDur));

      // Find frame where cumulative energy reaches targetMass
      let frameIdx = cumulativeEnergy.findIndex((val) => val >= targetMass);
      if (frameIdx < 0) frameIdx = activeSlice.length;

      const mappedEnd =
        i === tokens.length - 1
          ? roundTime(activeEnd)
          : roundTime(Math.max(wordStart + 0.04, activeStart + frameIdx * frameDur));

      aligned.push({
        id: makeId("w"),
        text: tokens[i],
        start: wordStart,
        end: mappedEnd,
        confidence: 0.82,
      });
      prevTime = mappedEnd;
    }

    return enforceMonotonicWordTimings(aligned, segmentStart, segmentEnd);
  } catch {
    return alignTokensBySpeechWeights(tokens, segmentStart, segmentEnd);
  }
}

function extractPcmSegment(audioPath: string, startSec: number, durationSec: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      getFfmpegBinary(),
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-ss",
        String(Math.max(0, startSec)),
        "-t",
        String(Math.max(0.1, durationSec)),
        "-i",
        audioPath,
        "-ac",
        "1",
        "-ar",
        "8000",
        "-f",
        "s16le",
        "pipe:1",
      ],
      { windowsHide: true }
    );
    const chunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(Buffer.concat(chunks));
      else reject(new Error("PCM extraction failed"));
    });
  });
}

export function enforceMonotonicWordTimings(
  words: WordTiming[],
  minStart: number,
  maxEnd: number
): WordTiming[] {
  if (!words.length) return [];
  const out: WordTiming[] = [];
  let cursor = roundTime(Math.max(0, minStart));
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const wStart = roundTime(Math.max(cursor, w.start));
    const wEnd = roundTime(
      i === words.length - 1
        ? Math.min(maxEnd, Math.max(wStart + 0.05, w.end))
        : Math.max(wStart + 0.04, w.end)
    );
    out.push({
      ...w,
      start: wStart,
      end: wEnd,
    });
    cursor = wEnd;
  }
  return out;
}

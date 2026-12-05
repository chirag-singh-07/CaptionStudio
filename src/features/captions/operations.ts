import type { AnimationPresetId, CaptionItem, CaptionPosition, WordTiming } from "@/types/caption";
import { DEFAULT_POSITION } from "./presets";

export function makeId(prefix = "cap"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function roundTime(seconds: number): number {
  return Math.max(0, Math.round(seconds * 1000) / 1000);
}

/**
 * Generates character-weighted word timings across [start, end] ONLY for manual text edits
 * or manually created captions (AI transcription uses real word timestamps / forced alignment).
 */
export function buildProportionalWordTimings(text: string, start: number, end: number): WordTiming[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const safeStart = roundTime(start);
  const safeEnd = roundTime(Math.max(safeStart + 0.1, end));
  const duration = safeEnd - safeStart;
  const weights = tokens.map((t) => Math.max(1, t.length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  let cursor = safeStart;
  return tokens.map((token, idx) => {
    const share = (duration * weights[idx]) / totalWeight;
    const wStart = roundTime(cursor);
    const wEnd = idx === tokens.length - 1 ? safeEnd : roundTime(cursor + share);
    cursor += share;
    return {
      id: makeId("w"),
      text: token,
      start: wStart,
      end: Math.max(wStart + 0.04, wEnd),
    };
  });
}

export function createCaption(input: {
  start: number;
  end: number;
  text: string;
  animation?: AnimationPresetId;
  position?: CaptionPosition;
  words?: WordTiming[];
}): CaptionItem {
  const start = roundTime(input.start);
  const end = roundTime(Math.max(start + 0.2, input.end));
  return {
    id: makeId("cap"),
    start,
    end,
    text: input.text,
    words: input.words?.length ? input.words : buildProportionalWordTimings(input.text, start, end),
    animation: input.animation ?? "word-pop",
    position: input.position ? { ...input.position } : { ...DEFAULT_POSITION },
    highlightEnabled: true,
  };
}

export function syncWordsToCaptionText(caption: CaptionItem, newText: string): WordTiming[] {
  const tokens = newText.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];

  // If word count matches existing words, preserve existing timestamps and update text
  if (caption.words.length === tokens.length) {
    return caption.words.map((w, i) => ({
      ...w,
      text: tokens[i],
    }));
  }

  return buildProportionalWordTimings(newText, caption.start, caption.end);
}

export function scaleWordsToRange(words: WordTiming[], oldStart: number, oldEnd: number, newStart: number, newEnd: number): WordTiming[] {
  if (!words.length) return [];
  const oldDur = Math.max(0.05, oldEnd - oldStart);
  const newDur = Math.max(0.1, newEnd - newStart);
  const ratio = newDur / oldDur;

  return words.map((w) => {
    const relStart = Math.max(0, w.start - oldStart);
    const relEnd = Math.max(relStart + 0.04, w.end - oldStart);
    const mappedStart = roundTime(newStart + relStart * ratio);
    const mappedEnd = roundTime(Math.min(newEnd, newStart + relEnd * ratio));
    return {
      ...w,
      start: mappedStart,
      end: Math.max(mappedStart + 0.03, mappedEnd),
    };
  });
}

export function splitCaptionAtWord(caption: CaptionItem, wordIndex?: number): [CaptionItem, CaptionItem] {
  const words = caption.words.length
    ? caption.words
    : buildProportionalWordTimings(caption.text, caption.start, caption.end);

  if (words.length < 2) {
    const mid = roundTime((caption.start + caption.end) / 2);
    const first: CaptionItem = {
      ...caption,
      end: mid,
      words: buildProportionalWordTimings(caption.text, caption.start, mid),
    };
    const second: CaptionItem = {
      ...caption,
      id: makeId("cap"),
      start: mid,
      end: Math.max(mid + 0.2, caption.end),
      text: caption.text,
      words: buildProportionalWordTimings(caption.text, mid, Math.max(mid + 0.2, caption.end)),
    };
    return [first, second];
  }

  const splitIdx =
    wordIndex !== undefined && wordIndex > 0 && wordIndex < words.length
      ? wordIndex
      : Math.ceil(words.length / 2);

  const leftWords = words.slice(0, splitIdx);
  const rightWords = words.slice(splitIdx);
  const splitTime = roundTime(rightWords[0].start);

  const first: CaptionItem = {
    ...caption,
    end: Math.max(caption.start + 0.15, splitTime),
    text: leftWords.map((w) => w.text).join(" "),
    words: leftWords,
  };

  const second: CaptionItem = {
    ...caption,
    id: makeId("cap"),
    start: splitTime,
    end: Math.max(splitTime + 0.15, caption.end),
    text: rightWords.map((w) => w.text).join(" "),
    words: rightWords,
  };

  return [first, second];
}

export function mergeTwoCaptions(first: CaptionItem, second: CaptionItem): CaptionItem {
  const [earlier, later] = first.start <= second.start ? [first, second] : [second, first];
  const earlierWords = earlier.words.length
    ? earlier.words
    : buildProportionalWordTimings(earlier.text, earlier.start, earlier.end);
  const laterWords = later.words.length
    ? later.words
    : buildProportionalWordTimings(later.text, later.start, later.end);

  const mergedWords = [...earlierWords, ...laterWords];
  return {
    ...earlier,
    start: earlier.start,
    end: Math.max(earlier.end, later.end),
    text: [earlier.text.trim(), later.text.trim()].filter(Boolean).join(" "),
    words: mergedWords,
  };
}

export function normalizeCaptionsOrderAndOverlaps(
  list: CaptionItem[],
  minDuration = 0.15
): CaptionItem[] {
  const sorted = [...list]
    .map((cap) => {
      const start = roundTime(Math.max(0, cap.start));
      const end = roundTime(Math.max(start + minDuration, cap.end));
      return { ...cap, start, end };
    })
    .sort((a, b) => a.start - b.start || a.end - b.end);

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (curr.start < prev.end) {
      // Gently clamp previous caption end unless it shrinks below minDuration
      const newPrevEnd = roundTime(Math.max(prev.start + minDuration, curr.start));
      if (newPrevEnd < prev.end) {
        sorted[i - 1] = {
          ...prev,
          end: newPrevEnd,
          words: scaleWordsToRange(prev.words, prev.start, prev.end, prev.start, newPrevEnd),
        };
      }
      if (curr.start < sorted[i - 1].end) {
        const shiftedStart = sorted[i - 1].end;
        const dur = Math.max(minDuration, curr.end - curr.start);
        const shiftedEnd = roundTime(shiftedStart + dur);
        sorted[i] = {
          ...curr,
          start: shiftedStart,
          end: shiftedEnd,
          words: scaleWordsToRange(curr.words, curr.start, curr.end, shiftedStart, shiftedEnd),
        };
      }
    }
  }

  return sorted;
}

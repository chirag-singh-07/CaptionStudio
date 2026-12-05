"use client";

import { create } from "zustand";
import {
  createCaption,
  makeId,
  mergeTwoCaptions,
  normalizeCaptionsOrderAndOverlaps,
  roundTime,
  scaleWordsToRange,
  splitCaptionAtWord,
  syncWordsToCaptionText,
} from "@/features/captions/operations";
import { createDefaultStyleSettings, getPresetTypography } from "@/features/captions/presets";
import type {
  AnimationConfig,
  AnimationPresetId,
  CaptionItem,
  CaptionTypography,
  ProjectStyleSettings,
  StylePresetId,
} from "@/types/caption";
import type { AspectRatio, ProjectData, TranscriptionLanguage, VideoMetadata } from "@/types/project";

interface EditorSnapshot {
  captions: CaptionItem[];
  styleSettings: ProjectStyleSettings;
  aspectRatio: AspectRatio;
}

const MAX_HISTORY = 60;
let lastTextEditGroup: { id: string; at: number } | null = null;

function cloneSnapshot(state: {
  captions: CaptionItem[];
  styleSettings: ProjectStyleSettings;
  aspectRatio: AspectRatio;
}): EditorSnapshot {
  return {
    captions: structuredClone(state.captions),
    styleSettings: structuredClone(state.styleSettings),
    aspectRatio: state.aspectRatio,
  };
}

export interface EditorState {
  projectId: string | null;
  projectName: string;
  aspectRatio: AspectRatio;
  language: TranscriptionLanguage;
  detectedLanguage: string | null;
  video: VideoMetadata | null;
  styleSettings: ProjectStyleSettings;
  captions: CaptionItem[];
  timelineZoom: number;

  selectedCaptionIds: string[];
  activeCaptionId: string | null;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  volume: number;
  muted: boolean;
  playbackRate: number;
  showCaptions: boolean;
  searchQuery: string;

  historyPast: EditorSnapshot[];
  historyFuture: EditorSnapshot[];
  isDirty: boolean;
  isSaving: boolean;
  lastSavedAt: string | null;

  hydrateProject: (project: ProjectData) => void;
  setProjectName: (name: string) => void;
  setVideo: (video: VideoMetadata | null) => void;
  setDetectedLanguage: (lang: string | null) => void;
  replaceCaptions: (captions: CaptionItem[], detectedLanguage?: string | null) => void;

  pushHistory: () => void;
  undo: () => void;
  redo: () => void;

  selectCaption: (id: string | null, multi?: boolean) => void;
  selectMultiple: (ids: string[]) => void;

  addCaptionAt: (start?: number, text?: string) => string;
  updateCaption: (id: string, patch: Partial<CaptionItem>, recordHistory?: boolean) => void;
  updateCaptionText: (id: string, newText: string) => void;
  updateCaptionTimes: (id: string, start: number, end: number, recordHistory?: boolean) => void;
  updateWordTiming: (captionId: string, wordId: string, start: number, end: number) => void;
  deleteCaptions: (ids?: string[]) => void;
  duplicateCaption: (id: string) => void;
  splitCaption: (id: string, wordIndex?: number) => void;
  mergeSelectedCaptions: () => void;
  moveCaptionOrder: (id: string, delta: -1 | 1) => void;

  applyPreset: (presetId: StylePresetId) => void;
  updateStyleSettings: (patch: Partial<ProjectStyleSettings>, recordHistory?: boolean) => void;
  updateTypography: (patch: Partial<CaptionTypography>, recordHistory?: boolean) => void;
  updateAnimationConfig: (patch: Partial<AnimationConfig>, recordHistory?: boolean) => void;
  applyAnimationToSelected: (preset: AnimationPresetId, config?: Partial<AnimationConfig>) => void;
  applyAnimationToAll: (preset: AnimationPresetId, config?: Partial<AnimationConfig>) => void;
  applyTypographyToSelected: (patch: Partial<CaptionTypography>) => void;

  setAspectRatio: (ratio: AspectRatio) => void;
  setLanguage: (lang: TranscriptionLanguage) => void;
  setTimelineZoom: (zoom: number) => void;
  setCurrentTime: (time: number) => void;
  setDuration: (duration: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
  setPlaybackRate: (rate: number) => void;
  setShowCaptions: (show: boolean) => void;
  setSearchQuery: (q: string) => void;
  setSaving: (saving: boolean) => void;
  markSaved: (savedAt: string) => void;
}

export const useEditorStore = create<EditorState>((set, get) => ({
  projectId: null,
  projectName: "Untitled Project",
  aspectRatio: "9:16",
  language: "auto",
  detectedLanguage: null,
  video: null,
  styleSettings: createDefaultStyleSettings("creator-style"),
  captions: [],
  timelineZoom: 60,

  selectedCaptionIds: [],
  activeCaptionId: null,
  currentTime: 0,
  duration: 30,
  isPlaying: false,
  volume: 1,
  muted: false,
  playbackRate: 1,
  showCaptions: true,
  searchQuery: "",

  historyPast: [],
  historyFuture: [],
  isDirty: false,
  isSaving: false,
  lastSavedAt: null,

  hydrateProject: (project) =>
    set({
      projectId: project.id,
      projectName: project.name,
      aspectRatio: project.aspectRatio,
      language: project.language,
      detectedLanguage: project.detectedLanguage,
      video: project.video,
      styleSettings: project.styleSettings,
      captions: project.captions,
      timelineZoom: project.timelineZoom || 60,
      duration:
        project.video?.duration ||
        Math.max(30, project.captions.reduce((m, c) => Math.max(m, c.end), 0)),
      selectedCaptionIds: project.captions[0] ? [project.captions[0].id] : [],
      activeCaptionId: project.captions[0]?.id ?? null,
      historyPast: [],
      historyFuture: [],
      isDirty: false,
      lastSavedAt: project.updatedAt,
    }),

  setProjectName: (name) => set({ projectName: name, isDirty: true }),

  setVideo: (video) =>
    set((s) => ({
      video,
      duration: video?.duration || s.duration,
      currentTime: 0,
      isPlaying: false,
    })),

  setDetectedLanguage: (lang) => set({ detectedLanguage: lang }),

  replaceCaptions: (captions, detectedLanguage) => {
    const s = get();
    const past = [...s.historyPast.slice(-(MAX_HISTORY - 1)), cloneSnapshot(s)];
    set({
      captions,
      detectedLanguage: detectedLanguage ?? s.detectedLanguage,
      selectedCaptionIds: captions[0] ? [captions[0].id] : [],
      activeCaptionId: captions[0]?.id ?? null,
      historyPast: past,
      historyFuture: [],
      isDirty: true,
    });
  },

  pushHistory: () => {
    const s = get();
    const past = [...s.historyPast.slice(-(MAX_HISTORY - 1)), cloneSnapshot(s)];
    set({ historyPast: past, historyFuture: [] });
  },

  undo: () => {
    const s = get();
    if (!s.historyPast.length) return;
    const previous = s.historyPast[s.historyPast.length - 1];
    const newPast = s.historyPast.slice(0, -1);
    const future = [cloneSnapshot(s), ...s.historyFuture.slice(0, MAX_HISTORY - 1)];
    set({
      captions: previous.captions,
      styleSettings: previous.styleSettings,
      aspectRatio: previous.aspectRatio,
      historyPast: newPast,
      historyFuture: future,
      isDirty: true,
    });
  },

  redo: () => {
    const s = get();
    if (!s.historyFuture.length) return;
    const next = s.historyFuture[0];
    const newFuture = s.historyFuture.slice(1);
    const past = [...s.historyPast.slice(-(MAX_HISTORY - 1)), cloneSnapshot(s)];
    set({
      captions: next.captions,
      styleSettings: next.styleSettings,
      aspectRatio: next.aspectRatio,
      historyPast: past,
      historyFuture: newFuture,
      isDirty: true,
    });
  },

  selectCaption: (id, multi = false) =>
    set((s) => {
      if (!id) return { selectedCaptionIds: [], activeCaptionId: null };
      if (!multi) {
        return { selectedCaptionIds: [id], activeCaptionId: id };
      }
      const exists = s.selectedCaptionIds.includes(id);
      const nextIds = exists
        ? s.selectedCaptionIds.filter((item) => item !== id)
        : [...s.selectedCaptionIds, id];
      return {
        selectedCaptionIds: nextIds,
        activeCaptionId: exists ? nextIds[0] ?? null : id,
      };
    }),

  selectMultiple: (ids) =>
    set({
      selectedCaptionIds: ids,
      activeCaptionId: ids[0] ?? null,
    }),

  addCaptionAt: (start, text = "New caption line") => {
    const s = get();
    s.pushHistory();
    const lastEnd = s.captions.length ? s.captions[s.captions.length - 1].end : 0;
    const effectiveStart = roundTime(start ?? Math.max(s.currentTime, lastEnd));
    const effectiveEnd = roundTime(effectiveStart + 2.2);
    const item = createCaption({
      start: effectiveStart,
      end: effectiveEnd,
      text,
      animation: s.styleSettings.animation.preset,
      position: s.styleSettings.defaultPosition,
    });
    const next = normalizeCaptionsOrderAndOverlaps([...s.captions, item]);
    set({
      captions: next,
      selectedCaptionIds: [item.id],
      activeCaptionId: item.id,
      isDirty: true,
    });
    return item.id;
  },

  updateCaption: (id, patch, recordHistory = true) => {
    const s = get();
    if (recordHistory) s.pushHistory();
    const next = s.captions.map((c) => (c.id === id ? { ...c, ...patch } : c));
    set({ captions: next, isDirty: true });
  },

  updateCaptionText: (id, newText) => {
    const s = get();
    const now = Date.now();
    if (!lastTextEditGroup || lastTextEditGroup.id !== id || now - lastTextEditGroup.at > 1500) {
      s.pushHistory();
    }
    lastTextEditGroup = { id, at: now };
    const next = s.captions.map((c) =>
      c.id === id
        ? {
            ...c,
            text: newText,
            words: syncWordsToCaptionText(c, newText),
          }
        : c
    );
    set({ captions: next, isDirty: true });
  },

  updateCaptionTimes: (id, start, end, recordHistory = true) => {
    const s = get();
    if (recordHistory) s.pushHistory();
    const safeStart = roundTime(Math.max(0, start));
    const safeEnd = roundTime(Math.max(safeStart + 0.15, end));
    const updated = s.captions.map((c) => {
      if (c.id !== id) return c;
      return {
        ...c,
        start: safeStart,
        end: safeEnd,
        words: scaleWordsToRange(c.words, c.start, c.end, safeStart, safeEnd),
      };
    });
    set({
      captions: normalizeCaptionsOrderAndOverlaps(updated),
      isDirty: true,
    });
  },

  updateWordTiming: (captionId, wordId, start, end) => {
    const s = get();
    s.pushHistory();
    const next = s.captions.map((c) => {
      if (c.id !== captionId) return c;
      const words = c.words.map((w) =>
        w.id === wordId
          ? {
              ...w,
              start: roundTime(Math.max(c.start, start)),
              end: roundTime(Math.min(c.end, Math.max(start + 0.04, end))),
            }
          : w
      );
      return { ...c, words };
    });
    set({ captions: next, isDirty: true });
  },

  deleteCaptions: (ids) => {
    const s = get();
    const toDelete = new Set(ids ?? s.selectedCaptionIds);
    if (!toDelete.size) return;
    s.pushHistory();
    const next = s.captions.filter((c) => !toDelete.has(c.id));
    set({
      captions: next,
      selectedCaptionIds: next[0] ? [next[0].id] : [],
      activeCaptionId: next[0]?.id ?? null,
      isDirty: true,
    });
  },

  duplicateCaption: (id) => {
    const s = get();
    const target = s.captions.find((c) => c.id === id);
    if (!target) return;
    s.pushHistory();
    const dur = Math.max(0.2, target.end - target.start);
    const newStart = roundTime(target.end + 0.05);
    const newEnd = roundTime(newStart + dur);
    const copy: CaptionItem = {
      ...structuredClone(target),
      id: makeId("cap"),
      start: newStart,
      end: newEnd,
      words: scaleWordsToRange(target.words, target.start, target.end, newStart, newEnd).map((w) => ({
        ...w,
        id: makeId("w"),
      })),
    };
    const next = normalizeCaptionsOrderAndOverlaps([...s.captions, copy]);
    set({
      captions: next,
      selectedCaptionIds: [copy.id],
      activeCaptionId: copy.id,
      isDirty: true,
    });
  },

  splitCaption: (id, wordIndex) => {
    const s = get();
    const idx = s.captions.findIndex((c) => c.id === id);
    if (idx < 0) return;
    s.pushHistory();
    const [first, second] = splitCaptionAtWord(s.captions[idx], wordIndex);
    const next = [...s.captions];
    next.splice(idx, 1, first, second);
    set({
      captions: normalizeCaptionsOrderAndOverlaps(next),
      selectedCaptionIds: [second.id],
      activeCaptionId: second.id,
      isDirty: true,
    });
  },

  mergeSelectedCaptions: () => {
    const s = get();
    let targets = s.captions
      .filter((c) => s.selectedCaptionIds.includes(c.id))
      .sort((a, b) => a.start - b.start);

    // If only one caption is selected, merge it with the next caption chronologically
    if (targets.length === 1) {
      const sorted = [...s.captions].sort((a, b) => a.start - b.start);
      const pos = sorted.findIndex((c) => c.id === targets[0].id);
      if (pos >= 0 && pos + 1 < sorted.length) {
        targets = [sorted[pos], sorted[pos + 1]];
      }
    }

    if (targets.length < 2) return;
    s.pushHistory();

    let merged = targets[0];
    for (let i = 1; i < targets.length; i++) {
      merged = mergeTwoCaptions(merged, targets[i]);
    }
    const removedIds = new Set(targets.map((t) => t.id));
    const next = normalizeCaptionsOrderAndOverlaps([
      ...s.captions.filter((c) => !removedIds.has(c.id)),
      merged,
    ]);
    set({
      captions: next,
      selectedCaptionIds: [merged.id],
      activeCaptionId: merged.id,
      isDirty: true,
    });
  },

  moveCaptionOrder: (id, delta) => {
    const s = get();
    const sorted = [...s.captions].sort((a, b) => a.start - b.start);
    const idx = sorted.findIndex((c) => c.id === id);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= sorted.length) return;
    s.pushHistory();
    const a = sorted[idx];
    const b = sorted[targetIdx];
    const aDur = a.end - a.start;
    const bDur = b.end - b.start;
    const earlierStart = Math.min(a.start, b.start);
    const swappedAStart = delta > 0 ? roundTime(earlierStart + bDur + 0.05) : earlierStart;
    const swappedBStart = delta > 0 ? earlierStart : roundTime(earlierStart + aDur + 0.05);

    const updatedA: CaptionItem = {
      ...a,
      start: swappedAStart,
      end: roundTime(swappedAStart + aDur),
      words: scaleWordsToRange(a.words, a.start, a.end, swappedAStart, swappedAStart + aDur),
    };
    const updatedB: CaptionItem = {
      ...b,
      start: swappedBStart,
      end: roundTime(swappedBStart + bDur),
      words: scaleWordsToRange(b.words, b.start, b.end, swappedBStart, swappedBStart + bDur),
    };
    sorted[idx] = updatedB;
    sorted[targetIdx] = updatedA;
    set({
      captions: normalizeCaptionsOrderAndOverlaps(sorted),
      isDirty: true,
    });
  },

  applyPreset: (presetId) => {
    const s = get();
    s.pushHistory();
    const nextTypo = getPresetTypography(presetId);
    // Preserve custom font if user uploaded one
    if (s.styleSettings.typography.customFontName && s.styleSettings.typography.customFontUrl) {
      nextTypo.customFontName = s.styleSettings.typography.customFontName;
      nextTypo.customFontUrl = s.styleSettings.typography.customFontUrl;
    }
    set({
      styleSettings: {
        ...s.styleSettings,
        preset: presetId,
        typography: nextTypo,
      },
      isDirty: true,
    });
  },

  updateStyleSettings: (patch, recordHistory = true) => {
    const s = get();
    if (recordHistory) s.pushHistory();
    set({
      styleSettings: { ...s.styleSettings, ...patch },
      isDirty: true,
    });
  },

  updateTypography: (patch, recordHistory = true) => {
    const s = get();
    if (recordHistory) s.pushHistory();
    set({
      styleSettings: {
        ...s.styleSettings,
        typography: { ...s.styleSettings.typography, ...patch },
      },
      isDirty: true,
    });
  },

  updateAnimationConfig: (patch, recordHistory = true) => {
    const s = get();
    if (recordHistory) s.pushHistory();
    set({
      styleSettings: {
        ...s.styleSettings,
        animation: { ...s.styleSettings.animation, ...patch },
      },
      isDirty: true,
    });
  },

  applyAnimationToSelected: (preset, config) => {
    const s = get();
    const ids = new Set(s.selectedCaptionIds);
    if (!ids.size) return;
    s.pushHistory();
    set({
      captions: s.captions.map((c) =>
        ids.has(c.id)
          ? {
              ...c,
              animation: preset,
              animationConfig: config ? { ...(c.animationConfig ?? {}), ...config } : c.animationConfig,
            }
          : c
      ),
      isDirty: true,
    });
  },

  applyAnimationToAll: (preset, config) => {
    const s = get();
    s.pushHistory();
    const nextAnim: AnimationConfig = {
      ...s.styleSettings.animation,
      preset,
      ...(config ?? {}),
    };
    set({
      styleSettings: {
        ...s.styleSettings,
        animation: nextAnim,
      },
      captions: s.captions.map((c) => ({
        ...c,
        animation: preset,
        animationConfig: undefined,
      })),
      isDirty: true,
    });
  },

  applyTypographyToSelected: (patch) => {
    const s = get();
    const ids = new Set(s.selectedCaptionIds);
    if (!ids.size) return;
    s.pushHistory();
    set({
      captions: s.captions.map((c) =>
        ids.has(c.id)
          ? { ...c, typography: { ...(c.typography ?? {}), ...patch } }
          : c
      ),
      isDirty: true,
    });
  },

  setAspectRatio: (ratio) => {
    const s = get();
    s.pushHistory();
    set({ aspectRatio: ratio, isDirty: true });
  },

  setLanguage: (lang) => set({ language: lang, isDirty: true }),
  setTimelineZoom: (zoom) => set({ timelineZoom: Math.max(15, Math.min(200, zoom)), isDirty: true }),
  setCurrentTime: (time) => set({ currentTime: Math.max(0, time) }),
  setDuration: (duration) => set({ duration: Math.max(1, duration) }),
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)) }),
  setMuted: (muted) => set({ muted }),
  setPlaybackRate: (rate) => set({ playbackRate: rate }),
  setShowCaptions: (show) => set({ showCaptions: show }),
  setSearchQuery: (q) => set({ searchQuery: q }),
  setSaving: (saving) => set({ isSaving: saving }),
  markSaved: (savedAt) => set({ isDirty: false, isSaving: false, lastSavedAt: savedAt }),
}));

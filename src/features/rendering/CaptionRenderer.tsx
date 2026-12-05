"use client";

import React from "react";
import { evaluateContainerMotion } from "@/features/animations/catalog";
import { DEFAULT_ANIMATION_CONFIG, getPresetTypography, STYLE_PRESET_MAP } from "@/features/captions/presets";
import type {
  AnimationConfig,
  CaptionItem,
  CaptionTypography,
  ProjectStyleSettings,
  WordTiming,
} from "@/types/caption";

function hexToRgba(hex: string, alpha: number): string {
  if (alpha <= 0) return "transparent";
  if (hex.startsWith("rgba") || hex.startsWith("rgb")) return hex;
  const clean = hex.replace("#", "");
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return hex;
}

function buildClipPath(progress: number, direction: AnimationConfig["direction"]): string | undefined {
  if (progress >= 0.999) return undefined;
  const pct = Math.max(0, Math.min(100, (1 - progress) * 100));
  switch (direction) {
    case "right":
      return `inset(0 0 0 ${pct}%)`;
    case "down":
      return `inset(${pct}% 0 0 0)`;
    case "up":
      return `inset(0 0 ${pct}% 0)`;
    case "left":
    default:
      return `inset(0 ${pct}% 0 0)`;
  }
}

function computeVisibleWords(
  words: WordTiming[],
  isTypewriter: boolean,
  uppercase: boolean,
  visibleCharCount: number
): Array<{ word: WordTiming; displayWord: string }> {
  if (!isTypewriter) {
    return words.map((w) => ({
      word: w,
      displayWord: uppercase ? w.text.toUpperCase() : w.text,
    }));
  }
  let remaining = visibleCharCount;
  const out: Array<{ word: WordTiming; displayWord: string }> = [];
  for (const w of words) {
    if (remaining <= 0) break;
    const raw = uppercase ? w.text.toUpperCase() : w.text;
    const chars = Array.from(raw);
    if (chars.length > remaining) {
      out.push({ word: w, displayWord: chars.slice(0, remaining).join("") });
      remaining = 0;
    } else {
      out.push({ word: w, displayWord: raw });
      remaining -= chars.length + 1;
    }
  }
  return out;
}

export interface CaptionRendererProps {
  caption: CaptionItem;
  currentTime: number;
  styleSettings: ProjectStyleSettings;
  compositionWidth: number;
  compositionHeight: number;
  isSelected?: boolean;
  interactive?: boolean;
  onPointerDownCaption?: (e: React.PointerEvent<HTMLDivElement>, captionId: string) => void;
}

export const CaptionRenderer: React.FC<CaptionRendererProps> = ({
  caption,
  currentTime,
  styleSettings,
  compositionWidth,
  compositionHeight,
  isSelected = false,
  interactive = false,
  onPointerDownCaption,
}) => {
  const effectivePresetId = caption.stylePreset ?? styleSettings.preset;
  const presetDef = STYLE_PRESET_MAP.get(effectivePresetId);
  const baseTypo: CaptionTypography = {
    ...getPresetTypography(styleSettings.preset),
    ...styleSettings.typography,
    ...(caption.typography ?? {}),
  };

  const animConfig: AnimationConfig = {
    ...DEFAULT_ANIMATION_CONFIG,
    ...styleSettings.animation,
    preset: caption.animation || styleSettings.animation.preset,
    ...(caption.animationConfig ?? {}),
  };

  const elapsed = Math.max(0, currentTime - caption.start);
  const captionDuration = Math.max(0.1, caption.end - caption.start);
  const motion = evaluateContainerMotion(elapsed, captionDuration, animConfig);

  // Scale font metrics proportionally to composition height/width (1080p reference)
  const minDim = Math.min(compositionWidth, compositionHeight);
  const scaleFactor = minDim / 1080;
  const scaledFontSize = Math.max(12, Math.round(baseTypo.fontSize * scaleFactor));
  const scaledPaddingX = Math.round(baseTypo.paddingX * scaleFactor);
  const scaledPaddingY = Math.round(baseTypo.paddingY * scaleFactor);
  const scaledOutline = baseTypo.outlineWidth * scaleFactor;
  const scaledShadowBlur = baseTypo.shadowBlur * scaleFactor;
  const scaledShadowY = baseTypo.shadowOffsetY * scaleFactor;
  const scaledRadius = Math.round(baseTypo.borderRadius * scaleFactor);

  const posX = caption.position?.x ?? styleSettings.defaultPosition.x;
  const posY = caption.position?.y ?? styleSettings.defaultPosition.y;
  const offsetX = (caption.position?.offsetX ?? 0) * scaleFactor;
  const offsetY = (caption.position?.offsetY ?? 0) * scaleFactor;

  const isGradient = effectivePresetId === "gradient" && Boolean(presetDef?.gradientText);
  const isBubble = effectivePresetId === "bubble";
  const isGlass = effectivePresetId === "glass";
  const isRetro = effectivePresetId === "retro";
  const isNeon = effectivePresetId === "neon-glow" || animConfig.preset === "neon-flicker";

  const words: WordTiming[] = caption.words.length
    ? caption.words
    : [{ id: "full", text: caption.text, start: caption.start, end: caption.end }];

  const isKaraokePreset =
    animConfig.preset === "karaoke-highlight" ||
    animConfig.preset === "word-by-word-highlight" ||
    animConfig.preset === "punchy-creator";

  const useKaraoke =
    (caption.highlightEnabled ?? styleSettings.karaokeEnabled) &&
    (isKaraokePreset ||
      animConfig.preset === "word-pop" ||
      animConfig.preset === "smooth-word-reveal");

  // Typewriter character slicing across words (precomputed purely)
  const fullText = baseTypo.uppercase ? caption.text.toUpperCase() : caption.text;
  const visibleCharCount =
    animConfig.preset === "typewriter"
      ? Math.max(1, Math.ceil(Array.from(fullText).length * motion.typewriterProgress))
      : Infinity;

  const visibleWords = computeVisibleWords(
    words,
    animConfig.preset === "typewriter",
    baseTypo.uppercase,
    visibleCharCount
  );

  const bgColor = hexToRgba(baseTypo.backgroundColor, baseTypo.backgroundOpacity);

  // Build clean text-shadow for outline/glow/glitch
  const shadows: string[] = [];
  if (scaledShadowBlur > 0 || scaledShadowY !== 0) {
    shadows.push(`0 ${scaledShadowY}px ${scaledShadowBlur}px ${baseTypo.shadowColor}`);
  }
  if (isNeon) {
    shadows.push(`0 0 ${Math.round(14 * scaleFactor)}px ${baseTypo.highlightColor}`);
  }
  if (motion.rgbSplitPx > 0.2) {
    const split = motion.rgbSplitPx * scaleFactor;
    shadows.push(`${-split}px 0 0 #FF3EE8`, `${split}px 0 0 #45EFFF`);
  }
  const textShadow = shadows.length ? shadows.join(", ") : "none";

  const clipPath = buildClipPath(motion.clipProgress, motion.clipDirection);

  const fontFamilyStack = baseTypo.customFontName
    ? `'${baseTypo.customFontName}', ${baseTypo.fontFamily}, 'Noto Sans Gujarati', 'Nirmala UI', 'Shruti', sans-serif`
    : `${baseTypo.fontFamily}, 'Noto Sans Gujarati', 'Nirmala UI', 'Shruti', sans-serif`;

  return (
    <div
      style={{
        position: "absolute",
        left: `${posX}%`,
        top: `${posY}%`,
        transform: `translate(-50%, -50%) translate(${offsetX + motion.translateX * scaleFactor + motion.glitchOffsetX * scaleFactor}px, ${offsetY + motion.translateY * scaleFactor}px) scale(${motion.scale})`,
        maxWidth: `${baseTypo.maxLineWidth}%`,
        width: "max-content",
        opacity: motion.opacity,
        filter: motion.blurPx > 0.1 ? `blur(${motion.blurPx * scaleFactor}px)` : undefined,
        clipPath,
        pointerEvents: interactive ? "auto" : "none",
        userSelect: "none",
        zIndex: 20,
      }}
      onPointerDown={interactive && onPointerDownCaption ? (e) => onPointerDownCaption(e, caption.id) : undefined}
    >
      <div
        style={{
          position: "relative",
          fontFamily: fontFamilyStack,
          fontSize: `${scaledFontSize}px`,
          fontWeight: baseTypo.fontWeight,
          fontStyle: baseTypo.italic ? "italic" : "normal",
          letterSpacing: `${(baseTypo.letterSpacing + motion.letterSpacingDelta) * scaleFactor}px`,
          lineHeight: baseTypo.lineHeight,
          textAlign: baseTypo.textAlign,
          backgroundColor: bgColor,
          padding: `${scaledPaddingY}px ${scaledPaddingX}px`,
          borderRadius: `${scaledRadius}px`,
          border: isGlass
            ? "1px solid rgba(255,255,255,0.38)"
            : isRetro
              ? "2px solid #F778B7"
              : isSelected && interactive
                ? "1.5px dashed rgba(211, 243, 107, 0.85)"
                : "none",
          backdropFilter: isGlass ? "blur(10px)" : undefined,
          boxShadow: isGlass || isBubble ? "0 8px 28px rgba(0,0,0,0.45)" : undefined,
          cursor: interactive ? "grab" : "default",
          display: "inline-flex",
          flexWrap: "wrap",
          justifyContent:
            baseTypo.textAlign === "left"
              ? "flex-start"
              : baseTypo.textAlign === "right"
                ? "flex-end"
                : "center",
          alignItems: "baseline",
          gap: `${Math.round(scaledFontSize * 0.22)}px`,
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
        }}
      >
        {visibleWords.map(({ word, displayWord }, wordIdx) => {

          const wordElapsed = currentTime - word.start;
          const isActiveWord = currentTime >= word.start && currentTime <= word.end;
          const isSpoken = currentTime >= word.start;

          // Word-level entrance animations
          let wordOpacity = 1;
          let wordScale = 1;
          let wordTranslateY = 0;

          if (animConfig.preset === "word-pop") {
            if (wordElapsed < 0) {
              wordOpacity = 0;
            } else {
              const p = Math.min(1, wordElapsed / 0.14);
              wordOpacity = p;
              // Overshoot pop
              wordScale = p < 0.7 ? 0.72 + (p / 0.7) * 0.36 : 1.08 - ((p - 0.7) / 0.3) * 0.08;
            }
          } else if (animConfig.preset === "smooth-word-reveal") {
            if (wordElapsed < 0) {
              wordOpacity = 0;
            } else {
              const p = Math.min(1, wordElapsed / 0.22);
              const eased = 1 - Math.pow(1 - p, 3);
              wordOpacity = eased;
              wordTranslateY = (1 - eased) * 10 * scaleFactor;
            }
          }

          if (useKaraoke && isActiveWord) {
            wordScale *= baseTypo.activeWordScale;
          }

          let wordColor = baseTypo.textColor;
          if (useKaraoke) {
            if (isActiveWord) {
              wordColor = baseTypo.highlightColor;
            } else if (!isSpoken) {
              wordColor = baseTypo.inactiveTextColor;
            }
          }

          const activeBg =
            useKaraoke && isActiveWord && baseTypo.highlightBgOpacity > 0
              ? hexToRgba(baseTypo.highlightBgColor, baseTypo.highlightBgOpacity)
              : "transparent";

          return (
            <span
              key={`${word.id}-${wordIdx}`}
              style={{
                display: "inline-block",
                opacity: wordOpacity,
                transform: `translateY(${wordTranslateY}px) scale(${wordScale})`,
                transformOrigin: "center bottom",
                color: isGradient ? "transparent" : wordColor,
                backgroundImage: isGradient ? presetDef?.gradientText : undefined,
                backgroundClip: isGradient ? "text" : undefined,
                WebkitBackgroundClip: isGradient ? "text" : undefined,
                WebkitTextFillColor: isGradient ? "transparent" : undefined,
                backgroundColor: activeBg,
                borderRadius: activeBg !== "transparent" ? `${Math.round(6 * scaleFactor)}px` : undefined,
                padding: activeBg !== "transparent" ? `0 ${Math.round(6 * scaleFactor)}px` : undefined,
                WebkitTextStroke:
                  scaledOutline > 0 && !isGradient
                    ? `${scaledOutline * 2}px ${baseTypo.outlineColor}`
                    : undefined,
                paintOrder: "stroke fill",
                textShadow: isGradient ? "none" : textShadow,
              }}
            >
              {displayWord}
            </span>
          );
        })}

        {isBubble && (
          <span
            style={{
              position: "absolute",
              bottom: `-${Math.round(8 * scaleFactor)}px`,
              left: "50%",
              width: `${Math.round(16 * scaleFactor)}px`,
              height: `${Math.round(16 * scaleFactor)}px`,
              backgroundColor: bgColor,
              transform: "translateX(-50%) rotate(45deg)",
            }}
          />
        )}
      </div>
    </div>
  );
};

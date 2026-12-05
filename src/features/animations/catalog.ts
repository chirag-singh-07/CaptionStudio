import type { AnimationConfig, AnimationDirection, AnimationEasing, AnimationPresetId } from "@/types/caption";

export interface AnimationCatalogEntry {
  id: AnimationPresetId;
  name: string;
  category: "entrance" | "word" | "stylized" | "minimal";
  description: string;
  supportsDirection?: boolean;
  isWordLevel?: boolean;
}

export const ANIMATION_CATALOG: AnimationCatalogEntry[] = [
  { id: "word-pop", name: "Word Pop", category: "word", description: "Words pop cleanly into frame as they appear.", isWordLevel: true },
  { id: "bounce", name: "Bounce", category: "entrance", description: "Energetic vertical bounce entrance." },
  { id: "fade-in", name: "Fade In", category: "minimal", description: "Smooth opacity fade entrance." },
  { id: "slide-up", name: "Slide Up", category: "entrance", description: "Directional slide into position.", supportsDirection: true },
  { id: "slide-left", name: "Slide Left", category: "entrance", description: "Horizontal slide entrance.", supportsDirection: true },
  { id: "zoom-in", name: "Zoom In", category: "entrance", description: "Focused scale-down zoom settle." },
  { id: "typewriter", name: "Typewriter", category: "word", description: "Character-by-character progressive typing.", isWordLevel: true },
  { id: "glitch", name: "Glitch", category: "stylized", description: "Chromatic RGB split and deterministic micro-jitter." },
  { id: "karaoke-highlight", name: "Karaoke Highlight", category: "word", description: "Synchronized word-by-word color and pill highlight.", isWordLevel: true },
  { id: "scale-pop", name: "Scale Pop", category: "entrance", description: "Snappy overshoot scale entrance." },
  { id: "blur-reveal", name: "Blur Reveal", category: "stylized", description: "Soft out-of-focus blur clearing into sharp type." },
  { id: "elastic-bounce", name: "Elastic Bounce", category: "entrance", description: "Playful springy elastic settle." },
  { id: "wipe-reveal", name: "Wipe Reveal", category: "stylized", description: "Directional clip-path wipe reveal.", supportsDirection: true },
  { id: "neon-flicker", name: "Neon Flicker", category: "stylized", description: "Deterministic neon tube power-on flicker." },
  { id: "smooth-word-reveal", name: "Smooth Word Reveal", category: "word", description: "Words glide in smoothly synced to speech.", isWordLevel: true },
  { id: "word-by-word-highlight", name: "Word-by-Word Highlight", category: "word", description: "Full line visible, active word illuminated.", isWordLevel: true },
  { id: "spring", name: "Spring Animation", category: "entrance", description: "Natural physics spring motion.", supportsDirection: true },
  { id: "minimal-fade", name: "Minimal Fade", category: "minimal", description: "Subtle fade in and fade out." },
  { id: "punchy-creator", name: "Punchy Creator Style", category: "word", description: "Short-form creator pop + active word emphasis.", isWordLevel: true },
  { id: "cinematic-reveal", name: "Cinematic Reveal", category: "stylized", description: "Letter-spaced slow fade and micro-settle." },
  { id: "none", name: "None", category: "minimal", description: "Instant cut with no animation." },
];

export function applyEasing(t: number, easing: AnimationEasing): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case "linear":
      return x;
    case "ease-out":
      return 1 - Math.pow(1 - x, 3);
    case "ease-in-out":
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case "spring": {
      if (x === 0 || x === 1) return x;
      const c4 = (2 * Math.PI) / 3;
      return Math.pow(2, -9 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
    }
    case "bounce": {
      const n1 = 7.5625;
      const d1 = 2.75;
      let v = x;
      if (v < 1 / d1) return n1 * v * v;
      if (v < 2 / d1) return n1 * (v -= 1.5 / d1) * v + 0.75;
      if (v < 2.5 / d1) return n1 * (v -= 2.25 / d1) * v + 0.9375;
      return n1 * (v -= 2.625 / d1) * v + 0.984375;
    }
  }
}

export interface EvaluatedContainerMotion {
  opacity: number;
  scale: number;
  translateX: number;
  translateY: number;
  blurPx: number;
  clipProgress: number; // 0-1 for wipe
  clipDirection: AnimationDirection;
  glitchOffsetX: number;
  rgbSplitPx: number;
  letterSpacingDelta: number;
  typewriterProgress: number; // 0-1
}

export function evaluateContainerMotion(
  elapsedSec: number,
  captionDurationSec: number,
  config: AnimationConfig
): EvaluatedContainerMotion {
  const effectiveElapsed = Math.max(0, elapsedSec - (config.delay ?? 0));
  const dur = Math.max(0.05, (config.duration || 0.32) / Math.max(0.25, config.speed || 1));
  const rawProgress = Math.max(0, Math.min(1, effectiveElapsed / dur));
  const eased = applyEasing(rawProgress, config.easing);
  const intensity = config.intensity ?? 1;
  const dir = config.direction ?? "up";

  const base: EvaluatedContainerMotion = {
    opacity: 1,
    scale: 1,
    translateX: 0,
    translateY: 0,
    blurPx: 0,
    clipProgress: 1,
    clipDirection: dir,
    glitchOffsetX: 0,
    rgbSplitPx: 0,
    letterSpacingDelta: 0,
    typewriterProgress: 1,
  };

  if (effectiveElapsed === 0 && (config.delay ?? 0) > 0) {
    base.opacity = 0;
    return base;
  }

  switch (config.preset) {
    case "none":
      return base;
    case "fade-in":
      base.opacity = applyEasing(rawProgress, "ease-out");
      return base;
    case "minimal-fade": {
      const fadeIn = Math.min(1, effectiveElapsed / Math.min(dur, 0.25));
      const remaining = Math.max(0, captionDurationSec - elapsedSec);
      const fadeOut = Math.min(1, remaining / 0.18);
      base.opacity = Math.min(fadeIn, fadeOut);
      return base;
    }
    case "slide-up": {
      const dist = 26 * intensity;
      base.opacity = Math.min(1, rawProgress * 1.4);
      if (dir === "up") base.translateY = (1 - eased) * dist;
      else if (dir === "down") base.translateY = -(1 - eased) * dist;
      else if (dir === "left") base.translateX = (1 - eased) * dist;
      else base.translateX = -(1 - eased) * dist;
      return base;
    }
    case "slide-left": {
      const dist = 36 * intensity;
      base.opacity = Math.min(1, rawProgress * 1.4);
      base.translateX = (dir === "right" ? -1 : 1) * (1 - eased) * dist;
      return base;
    }
    case "bounce": {
      const bounceEased = applyEasing(rawProgress, "bounce");
      base.opacity = Math.min(1, rawProgress * 2);
      base.translateY = (1 - bounceEased) * 28 * intensity;
      base.scale = 0.82 + 0.18 * bounceEased;
      return base;
    }
    case "elastic-bounce": {
      const springEased = applyEasing(rawProgress, "spring");
      base.opacity = Math.min(1, rawProgress * 2);
      base.scale = 0.68 + 0.32 * springEased;
      base.translateY = (1 - springEased) * 20 * intensity;
      return base;
    }
    case "scale-pop":
    case "spring": {
      const springEased = applyEasing(rawProgress, "spring");
      base.opacity = Math.min(1, rawProgress * 2.2);
      base.scale = 0.72 + 0.28 * springEased;
      if (config.preset === "spring") {
        const dist = 16 * intensity;
        if (dir === "up") base.translateY = (1 - springEased) * dist;
        else if (dir === "down") base.translateY = -(1 - springEased) * dist;
        else if (dir === "left") base.translateX = (1 - springEased) * dist;
        else if (dir === "right") base.translateX = -(1 - springEased) * dist;
      }
      return base;
    }
    case "zoom-in": {
      base.opacity = Math.min(1, rawProgress * 1.6);
      base.scale = 1 + (1 - eased) * 0.42 * intensity;
      return base;
    }
    case "blur-reveal": {
      base.opacity = Math.min(1, rawProgress * 1.4);
      base.blurPx = (1 - eased) * 14 * intensity;
      base.scale = 0.94 + 0.06 * eased;
      return base;
    }
    case "wipe-reveal": {
      base.opacity = Math.min(1, rawProgress * 4);
      base.clipProgress = eased;
      return base;
    }
    case "glitch": {
      if (rawProgress < 1) {
        // Deterministic pseudo-noise based on time step
        const step = Math.floor(effectiveElapsed * 32);
        const wave = Math.sin(step * 12.9898) * 43758.5453;
        const frac = wave - Math.floor(wave);
        base.glitchOffsetX = (frac - 0.5) * 14 * intensity * (1 - rawProgress);
        base.rgbSplitPx = (1 - rawProgress) * 5 * intensity;
        base.opacity = rawProgress < 0.12 ? 0.5 : 1;
      }
      return base;
    }
    case "neon-flicker": {
      if (rawProgress < 1) {
        const pattern = [0.15, 0.95, 0.25, 1.0, 0.45, 0.9, 1.0];
        const idx = Math.min(pattern.length - 1, Math.floor(rawProgress * pattern.length));
        base.opacity = pattern[idx];
      }
      return base;
    }
    case "typewriter": {
      const revealDur = Math.max(0.35, Math.min(captionDurationSec * 0.85, dur * 2.2));
      base.typewriterProgress = Math.max(0.02, Math.min(1, effectiveElapsed / revealDur));
      return base;
    }
    case "cinematic-reveal": {
      base.opacity = applyEasing(Math.min(1, effectiveElapsed / Math.max(0.45, dur * 1.4)), "ease-out");
      base.letterSpacingDelta = (1 - eased) * 6 * intensity;
      base.blurPx = (1 - eased) * 4 * intensity;
      return base;
    }
    case "word-pop":
    case "punchy-creator": {
      const springEased = applyEasing(rawProgress, "spring");
      base.opacity = Math.min(1, rawProgress * 2.5);
      base.scale = (config.preset === "punchy-creator" ? 0.78 : 0.86) + (config.preset === "punchy-creator" ? 0.22 : 0.14) * springEased;
      return base;
    }
    case "smooth-word-reveal":
    case "karaoke-highlight":
    case "word-by-word-highlight": {
      base.opacity = Math.min(1, effectiveElapsed / 0.12);
      return base;
    }
  }
}

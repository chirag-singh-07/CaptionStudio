export type AnimationPresetId =
  | "none"
  | "word-pop"
  | "bounce"
  | "fade-in"
  | "slide-up"
  | "slide-left"
  | "zoom-in"
  | "typewriter"
  | "glitch"
  | "karaoke-highlight"
  | "scale-pop"
  | "blur-reveal"
  | "elastic-bounce"
  | "wipe-reveal"
  | "neon-flicker"
  | "smooth-word-reveal"
  | "word-by-word-highlight"
  | "spring"
  | "minimal-fade"
  | "punchy-creator"
  | "cinematic-reveal";

export type AnimationEasing = "linear" | "ease-out" | "ease-in-out" | "spring" | "bounce";
export type AnimationDirection = "up" | "down" | "left" | "right";

export interface AnimationConfig {
  preset: AnimationPresetId;
  duration: number; // seconds, e.g. 0.25 - 1.2
  speed: number; // multiplier, 0.5 - 2.5
  intensity: number; // 0.2 - 2.0
  delay: number; // seconds, 0 - 0.5
  easing: AnimationEasing;
  direction: AnimationDirection;
}

export type StylePresetId =
  | "bold-pop"
  | "clean-minimal"
  | "neon-glow"
  | "typewriter"
  | "soft-shadow"
  | "highlight"
  | "gradient"
  | "retro"
  | "glass"
  | "bubble"
  | "creator-style"
  | "podcast-style"
  | "cinematic"
  | "gaming-style"
  | "viral-shorts"
  | "minimal-white"
  | "yellow-creator"
  | "documentary";

export interface CaptionTypography {
  fontFamily: string;
  customFontName?: string;
  customFontUrl?: string;
  fontSize: number; // px at 1080p reference height/width
  fontWeight: number;
  italic: boolean;
  uppercase: boolean;
  textColor: string;
  highlightColor: string;
  inactiveTextColor: string;
  backgroundColor: string;
  backgroundOpacity: number; // 0 - 1
  highlightBgColor: string;
  highlightBgOpacity: number; // 0 - 1
  activeWordScale: number; // 1.0 - 1.35
  outlineWidth: number; // 0 - 8
  outlineColor: string;
  shadowBlur: number; // 0 - 30
  shadowColor: string;
  shadowOffsetY: number;
  borderRadius: number;
  letterSpacing: number;
  lineHeight: number;
  textAlign: "left" | "center" | "right";
  maxLineWidth: number; // percentage of frame width 40 - 95
  paddingX: number;
  paddingY: number;
}

export interface CaptionPosition {
  x: number; // 0 - 100 (% of frame width)
  y: number; // 0 - 100 (% of frame height)
  offsetX: number; // px offset
  offsetY: number; // px offset
}

export interface WordTiming {
  id: string;
  text: string;
  start: number; // seconds
  end: number; // seconds
  confidence?: number;
}

export interface CaptionItem {
  id: string;
  start: number; // seconds
  end: number; // seconds
  text: string;
  words: WordTiming[];
  animation: AnimationPresetId;
  animationConfig?: Partial<AnimationConfig>;
  stylePreset?: StylePresetId;
  typography?: Partial<CaptionTypography>;
  position: CaptionPosition;
  highlightEnabled?: boolean;
}

export interface ProjectStyleSettings {
  preset: StylePresetId;
  typography: CaptionTypography;
  animation: AnimationConfig;
  defaultPosition: CaptionPosition;
  karaokeEnabled: boolean;
  showCaptions: boolean;
}

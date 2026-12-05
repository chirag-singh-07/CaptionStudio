"use client";

import React, { useRef, useState } from "react";
import {
  Download,
  FileText,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  Upload,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import {
  Slider,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/primitives";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { ANIMATION_CATALOG } from "@/features/animations/catalog";
import { STYLE_PRESETS } from "@/features/captions/presets";
import { useEditorStore } from "@/stores/editor-store";
import type {
  AnimationDirection,
  AnimationEasing,
  AnimationPresetId,
} from "@/types/caption";
import type { ExportSettings, JobRecord } from "@/types/job";
import type { AspectRatio } from "@/types/project";

interface RightSidebarProps {
  projectId: string;
  renderJob: JobRecord | null;
  onStartRender: (settings: ExportSettings) => Promise<void>;
  onCancelJob: (jobId: string) => Promise<void>;
  onRetryJob: (jobId: string) => Promise<void>;
}

const FONT_OPTIONS = [
  { label: "Inter (Clean Sans)", value: "var(--font-inter), 'Inter', 'Noto Sans Gujarati', sans-serif" },
  { label: "Noto Sans Gujarati (ગુજરાતી)", value: "var(--font-gujarati), 'Noto Sans Gujarati', sans-serif" },
  { label: "Montserrat (Bold Creator)", value: "var(--font-montserrat), 'Montserrat', 'Noto Sans Gujarati', sans-serif" },
  { label: "Space Grotesk (Modern)", value: "var(--font-space-grotesk), 'Space Grotesk', 'Noto Sans Gujarati', sans-serif" },
  { label: "Plus Jakarta Sans", value: "var(--font-plus-jakarta), 'Plus Jakarta Sans', 'Noto Sans Gujarati', sans-serif" },
  { label: "JetBrains Mono (Typewriter)", value: "var(--font-jetbrains-mono), 'JetBrains Mono', 'Noto Sans Gujarati', monospace" },
  { label: "Playfair Display (Cinematic)", value: "var(--font-playfair), 'Playfair Display', 'Noto Sans Gujarati', serif" },
];

export const RightSidebar: React.FC<RightSidebarProps> = ({
  projectId,
  renderJob,
  onStartRender,
  onCancelJob,
  onRetryJob,
}) => {
  const { showToast } = useToast();
  const fontInputRef = useRef<HTMLInputElement>(null);

  const projectName = useEditorStore((s) => s.projectName);
  const video = useEditorStore((s) => s.video);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const styleSettings = useEditorStore((s) => s.styleSettings);
  const selectedCaptionIds = useEditorStore((s) => s.selectedCaptionIds);
  const activeCaptionId = useEditorStore((s) => s.activeCaptionId);
  const captions = useEditorStore((s) => s.captions);

  const applyPreset = useEditorStore((s) => s.applyPreset);
  const updateStyleSettings = useEditorStore((s) => s.updateStyleSettings);
  const updateTypography = useEditorStore((s) => s.updateTypography);
  const updateAnimationConfig = useEditorStore((s) => s.updateAnimationConfig);
  const applyAnimationToSelected = useEditorStore((s) => s.applyAnimationToSelected);
  const applyAnimationToAll = useEditorStore((s) => s.applyAnimationToAll);
  const applyTypographyToSelected = useEditorStore((s) => s.applyTypographyToSelected);
  const updateCaption = useEditorStore((s) => s.updateCaption);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);

  const selectedCaption = captions.find((c) => c.id === activeCaptionId) ?? null;

  const [exportResolution, setExportResolution] = useState<ExportSettings["resolution"]>("1080p");
  const [exportAspect, setExportAspect] = useState<AspectRatio>(aspectRatio);
  const [exportFps, setExportFps] = useState<24 | 30 | 60>(30);
  const [exportQuality, setExportQuality] = useState<ExportSettings["quality"]>("high");
  const [exportFilename, setExportFilename] = useState(
    projectName.toLowerCase().replace(/[^a-z0-9-_]+/gi, "-") || "caption-studio-export"
  );
  const [preserveAudio, setPreserveAudio] = useState(true);
  const [burnCaptions, setBurnCaptions] = useState(true);

  const typo = styleSettings.typography;
  const anim = styleSettings.animation;
  const isRendering = renderJob?.status === "queued" || renderJob?.status === "processing";

  async function handleCustomFontUpload(file: File | undefined) {
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append("font", file);
      const res = await fetch(`/api/projects/${projectId}/font`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Font upload failed");
      updateTypography({
        customFontName: data.fontName,
        customFontUrl: data.fontUrl,
      });
      showToast(`Loaded custom font "${data.fontName}"`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not load custom font", "error");
    } finally {
      if (fontInputRef.current) fontInputRef.current.value = "";
    }
  }

  function replayAnimationPreview() {
    if (!selectedCaption) return;
    setCurrentTime(Math.max(0, selectedCaption.start - 0.05));
    requestAnimationFrame(() => setCurrentTime(selectedCaption.start));
  }

  return (
    <aside className="bg-[#151619] border-l border-[#2C2D31] flex flex-col min-h-0 overflow-y-auto p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[10px] font-bold tracking-[1.1px] uppercase text-[#A4A4AC]">
          Caption Design &amp; Export
        </span>
        <span className="text-[10px] text-[#6F7078] font-semibold">03 / Studio</span>
      </div>

      <Tabs defaultValue="style" className="w-full">
        <TabsList>
          <TabsTrigger value="style">Style</TabsTrigger>
          <TabsTrigger value="animate">Animate</TabsTrigger>
          <TabsTrigger value="type">Type</TabsTrigger>
          <TabsTrigger value="export">Export</TabsTrigger>
        </TabsList>

        {/* TAB 1: STYLE PRESETS & COLORS */}
        <TabsContent value="style" className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-[#2C2D31] bg-[#1A1B1F] px-3 py-2">
            <div>
              <div className="text-xs font-semibold text-[#F4F4F5]">Karaoke Word Highlight</div>
              <div className="text-[10px] text-[#92939C]">Synced active word color &amp; scale</div>
            </div>
            <Switch
              checked={styleSettings.karaokeEnabled}
              onCheckedChange={(checked) => updateStyleSettings({ karaokeEnabled: checked })}
            />
          </div>

          <div>
            <Label>Style Presets (18)</Label>
            <div className="grid grid-cols-2 gap-2 max-h-[300px] overflow-y-auto pr-0.5">
              {STYLE_PRESETS.map((preset) => {
                const selected = styleSettings.preset === preset.id;
                const sampleTypo = { ...typo, ...preset.typography };
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`rounded-lg border p-2 text-center transition-all cursor-pointer bg-[#202125] hover:border-[#60626B] ${
                      selected
                        ? "border-[#D3F36B] shadow-[0_0_0_1px_rgba(211,243,107,0.3)]"
                        : "border-[#2C2D31]"
                    }`}
                  >
                    <div className="h-7 flex items-center justify-center overflow-hidden">
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] font-extrabold truncate max-w-full"
                        style={{
                          color: preset.gradientText ? "transparent" : sampleTypo.textColor,
                          backgroundImage: preset.gradientText,
                          backgroundClip: preset.gradientText ? "text" : undefined,
                          WebkitBackgroundClip: preset.gradientText ? "text" : undefined,
                          backgroundColor:
                            preset.gradientText || !sampleTypo.backgroundOpacity
                              ? "transparent"
                              : sampleTypo.backgroundColor,
                          textTransform: sampleTypo.uppercase ? "uppercase" : "none",
                        }}
                      >
                        {preset.sampleText}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#B5B5BC] mt-1 font-medium truncate">
                      {preset.name}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <Label>Text Color</Label>
              <input
                type="color"
                value={typo.textColor}
                onChange={(e) => updateTypography({ textColor: e.target.value })}
                className="w-full h-8 rounded-lg border border-[#2C2D31] bg-[#202125] p-1 cursor-pointer"
              />
            </div>
            <div>
              <Label>Active Word Color</Label>
              <input
                type="color"
                value={typo.highlightColor}
                onChange={(e) => updateTypography({ highlightColor: e.target.value })}
                className="w-full h-8 rounded-lg border border-[#2C2D31] bg-[#202125] p-1 cursor-pointer"
              />
            </div>
            <div>
              <Label>Inactive Word Color</Label>
              <input
                type="color"
                value={typo.inactiveTextColor}
                onChange={(e) => updateTypography({ inactiveTextColor: e.target.value })}
                className="w-full h-8 rounded-lg border border-[#2C2D31] bg-[#202125] p-1 cursor-pointer"
              />
            </div>
            <div>
              <Label>Background Color</Label>
              <input
                type="color"
                value={typo.backgroundColor}
                onChange={(e) => updateTypography({ backgroundColor: e.target.value })}
                className="w-full h-8 rounded-lg border border-[#2C2D31] bg-[#202125] p-1 cursor-pointer"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div>
              <div className="flex justify-between text-[10px] text-[#92939C] mb-1">
                <span>Background Opacity</span>
                <span className="font-mono">{Math.round(typo.backgroundOpacity * 100)}%</span>
              </div>
              <Slider
                value={[typo.backgroundOpacity]}
                min={0}
                max={1}
                step={0.05}
                onValueChange={([v]) => updateTypography({ backgroundOpacity: v }, false)}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 items-center">
              <div>
                <Label>Word Highlight Pill</Label>
                <input
                  type="color"
                  value={typo.highlightBgColor}
                  onChange={(e) => updateTypography({ highlightBgColor: e.target.value })}
                  className="w-full h-8 rounded-lg border border-[#2C2D31] bg-[#202125] p-1 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-[#92939C] mb-1">
                  <span>Pill Opacity</span>
                  <span className="font-mono">{Math.round(typo.highlightBgOpacity * 100)}%</span>
                </div>
                <Slider
                  value={[typo.highlightBgOpacity]}
                  min={0}
                  max={1}
                  step={0.05}
                  onValueChange={([v]) => updateTypography({ highlightBgOpacity: v }, false)}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[10px] text-[#92939C] mb-1">
                <span>Active Word Scale</span>
                <span className="font-mono">{typo.activeWordScale.toFixed(2)}×</span>
              </div>
              <Slider
                value={[typo.activeWordScale]}
                min={1}
                max={1.35}
                step={0.02}
                onValueChange={([v]) => updateTypography({ activeWordScale: v }, false)}
              />
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: ANIMATION LIBRARY */}
        <TabsContent value="animate" className="space-y-4">
          <div>
            <Label>Animation Preset (20 Effects)</Label>
            <Select
              value={anim.preset}
              onValueChange={(v) => updateAnimationConfig({ preset: v as AnimationPresetId })}
            >
              <SelectTrigger data-testid="animation-preset-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ANIMATION_CATALOG.map((entry) => (
                  <SelectItem key={entry.id} value={entry.id}>
                    {entry.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-3 rounded-xl border border-[#2C2D31] bg-[#18191C] p-3">
            <div>
              <div className="flex justify-between text-[10px] text-[#92939C] mb-1">
                <span>Duration</span>
                <span className="font-mono">{anim.duration.toFixed(2)}s</span>
              </div>
              <Slider
                value={[anim.duration]}
                min={0.1}
                max={1.5}
                step={0.05}
                onValueChange={([v]) => updateAnimationConfig({ duration: v }, false)}
              />
            </div>

            <div>
              <div className="flex justify-between text-[10px] text-[#92939C] mb-1">
                <span>Speed</span>
                <span className="font-mono">{anim.speed.toFixed(2)}×</span>
              </div>
              <Slider
                value={[anim.speed]}
                min={0.5}
                max={2.5}
                step={0.1}
                onValueChange={([v]) => updateAnimationConfig({ speed: v }, false)}
              />
            </div>

            <div>
              <div className="flex justify-between text-[10px] text-[#92939C] mb-1">
                <span>Intensity</span>
                <span className="font-mono">{anim.intensity.toFixed(2)}×</span>
              </div>
              <Slider
                value={[anim.intensity]}
                min={0.2}
                max={2}
                step={0.1}
                onValueChange={([v]) => updateAnimationConfig({ intensity: v }, false)}
              />
            </div>

            <div>
              <div className="flex justify-between text-[10px] text-[#92939C] mb-1">
                <span>Delay</span>
                <span className="font-mono">{anim.delay.toFixed(2)}s</span>
              </div>
              <Slider
                value={[anim.delay]}
                min={0}
                max={0.5}
                step={0.02}
                onValueChange={([v]) => updateAnimationConfig({ delay: v }, false)}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Easing</Label>
                <Select
                  value={anim.easing}
                  onValueChange={(v) => updateAnimationConfig({ easing: v as AnimationEasing })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="spring">Spring</SelectItem>
                    <SelectItem value="ease-out">Ease Out</SelectItem>
                    <SelectItem value="ease-in-out">Ease In-Out</SelectItem>
                    <SelectItem value="bounce">Bounce</SelectItem>
                    <SelectItem value="linear">Linear</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Direction</Label>
                <Select
                  value={anim.direction}
                  onValueChange={(v) => updateAnimationConfig({ direction: v as AnimationDirection })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="up">Up</SelectItem>
                    <SelectItem value="down">Down</SelectItem>
                    <SelectItem value="left">Left</SelectItem>
                    <SelectItem value="right">Right</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Button
              variant="default"
              className="w-full"
              disabled={!selectedCaption}
              onClick={replayAnimationPreview}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Preview on Active Caption
            </Button>

            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="purple"
                size="sm"
                disabled={!selectedCaptionIds.length}
                onClick={() => {
                  applyAnimationToSelected(anim.preset, anim);
                  showToast("Applied animation to selected caption(s)", "success");
                }}
              >
                <Wand2 className="h-3 w-3" />
                Apply Selected
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  applyAnimationToAll(anim.preset, anim);
                  showToast("Applied animation to all captions", "success");
                }}
              >
                <Sparkles className="h-3 w-3" />
                Apply All
              </Button>
            </div>
          </div>
        </TabsContent>

        {/* TAB 3: TYPOGRAPHY & POSITION */}
        <TabsContent value="type" className="space-y-4">
          <div>
            <Label>Font Family</Label>
            <Select
              value={typo.fontFamily}
              onValueChange={(v) => updateTypography({ fontFamily: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FONT_OPTIONS.map((f) => (
                  <SelectItem key={f.value} value={f.value}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <input
              ref={fontInputRef}
              type="file"
              accept=".ttf,.otf,.woff,.woff2"
              className="hidden"
              onChange={(e) => handleCustomFontUpload(e.target.files?.[0])}
            />
            <div className="flex items-center justify-between gap-2">
              <Button
                variant="default"
                size="sm"
                className="flex-1"
                onClick={() => fontInputRef.current?.click()}
              >
                <Upload className="h-3 w-3" />
                {typo.customFontName ? `Font: ${typo.customFontName}` : "Upload Custom Font"}
              </Button>
              {typo.customFontName ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    updateTypography({ customFontName: undefined, customFontUrl: undefined })
                  }
                >
                  Clear
                </Button>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <Label>Size (1080p px)</Label>
              <Input
                type="number"
                min={16}
                max={120}
                value={typo.fontSize}
                onChange={(e) => updateTypography({ fontSize: Number(e.target.value) || 40 })}
              />
            </div>
            <div>
              <Label>Weight</Label>
              <Select
                value={String(typo.fontWeight)}
                onValueChange={(v) => updateTypography({ fontWeight: Number(v) })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="400">Regular (400)</SelectItem>
                  <SelectItem value="600">Semibold (600)</SelectItem>
                  <SelectItem value="700">Bold (700)</SelectItem>
                  <SelectItem value="800">ExtraBold (800)</SelectItem>
                  <SelectItem value="900">Black (900)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Button
              size="sm"
              variant={typo.uppercase ? "primary" : "default"}
              onClick={() => updateTypography({ uppercase: !typo.uppercase })}
            >
              AA Upper
            </Button>
            <Button
              size="sm"
              variant={typo.italic ? "primary" : "default"}
              onClick={() => updateTypography({ italic: !typo.italic })}
            >
              Italic
            </Button>
            <Select
              value={typo.textAlign}
              onValueChange={(v) => updateTypography({ textAlign: v as "left" | "center" | "right" })}
            >
              <SelectTrigger className="h-7 text-[11px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="left">Left</SelectItem>
                <SelectItem value="center">Center</SelectItem>
                <SelectItem value="right">Right</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <Label>Outline Width</Label>
              <Input
                type="number"
                min={0}
                max={10}
                step={0.5}
                value={typo.outlineWidth}
                onChange={(e) => updateTypography({ outlineWidth: Number(e.target.value) || 0 })}
              />
            </div>
            <div>
              <Label>Outline Color</Label>
              <input
                type="color"
                value={typo.outlineColor}
                onChange={(e) => updateTypography({ outlineColor: e.target.value })}
                className="w-full h-8 rounded-lg border border-[#2C2D31] bg-[#202125] p-1 cursor-pointer"
              />
            </div>
            <div>
              <Label>Shadow Blur</Label>
              <Input
                type="number"
                min={0}
                max={40}
                step={1}
                value={typo.shadowBlur}
                onChange={(e) => updateTypography({ shadowBlur: Math.max(0, Number(e.target.value) || 0) })}
              />
            </div>
            <div>
              <Label>Shadow Offset Y</Label>
              <Input
                type="number"
                min={-20}
                max={30}
                step={1}
                value={typo.shadowOffsetY}
                onChange={(e) => updateTypography({ shadowOffsetY: Number(e.target.value) || 0 })}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <Label>Letter Spacing</Label>
              <Input
                type="number"
                min={-3}
                max={14}
                step={0.2}
                value={typo.letterSpacing}
                onChange={(e) => updateTypography({ letterSpacing: Number(e.target.value) || 0 })}
              />
            </div>
            <div>
              <Label>Line Height</Label>
              <Input
                type="number"
                min={0.9}
                max={2}
                step={0.05}
                value={typo.lineHeight}
                onChange={(e) => updateTypography({ lineHeight: Number(e.target.value) || 1.2 })}
              />
            </div>
            <div>
              <Label>Border Radius</Label>
              <Input
                type="number"
                min={0}
                max={32}
                value={typo.borderRadius}
                onChange={(e) => updateTypography({ borderRadius: Number(e.target.value) || 0 })}
              />
            </div>
            <div>
              <Label>Max Width (%)</Label>
              <Input
                type="number"
                min={40}
                max={95}
                value={typo.maxLineWidth}
                onChange={(e) => updateTypography({ maxLineWidth: Number(e.target.value) || 86 })}
              />
            </div>
          </div>

          <div className="rounded-xl border border-[#2C2D31] bg-[#18191C] p-3 space-y-2.5">
            <div className="text-[11px] font-bold text-[#E4E4E7]">
              Position {selectedCaption ? "(Active Caption)" : "(Default)"}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { label: "Top", y: 16 },
                { label: "Center", y: 50 },
                { label: "Lower", y: 74 },
                { label: "Bottom", y: 84 },
              ].map((pos) => (
                <Button
                  key={pos.label}
                  size="sm"
                  variant="default"
                  className="h-7 text-[10px]"
                  onClick={() => {
                    if (selectedCaption) {
                      updateCaption(selectedCaption.id, {
                        position: { ...selectedCaption.position, x: 50, y: pos.y },
                      });
                    } else {
                      updateStyleSettings({
                        defaultPosition: { ...styleSettings.defaultPosition, x: 50, y: pos.y },
                      });
                    }
                  }}
                >
                  {pos.label}
                </Button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>X (%)</Label>
                <Input
                  type="number"
                  min={5}
                  max={95}
                  value={selectedCaption?.position.x ?? styleSettings.defaultPosition.x}
                  onChange={(e) => {
                    const x = Math.max(5, Math.min(95, Number(e.target.value) || 50));
                    if (selectedCaption) {
                      updateCaption(selectedCaption.id, {
                        position: { ...selectedCaption.position, x },
                      });
                    } else {
                      updateStyleSettings({
                        defaultPosition: { ...styleSettings.defaultPosition, x },
                      });
                    }
                  }}
                />
              </div>
              <div>
                <Label>Y (%)</Label>
                <Input
                  type="number"
                  min={5}
                  max={95}
                  value={selectedCaption?.position.y ?? styleSettings.defaultPosition.y}
                  onChange={(e) => {
                    const y = Math.max(5, Math.min(95, Number(e.target.value) || 82));
                    if (selectedCaption) {
                      updateCaption(selectedCaption.id, {
                        position: { ...selectedCaption.position, y },
                      });
                    } else {
                      updateStyleSettings({
                        defaultPosition: { ...styleSettings.defaultPosition, y },
                      });
                    }
                  }}
                />
              </div>
              <div>
                <Label>Offset X (px)</Label>
                <Input
                  type="number"
                  min={-400}
                  max={400}
                  step={2}
                  value={selectedCaption?.position.offsetX ?? styleSettings.defaultPosition.offsetX}
                  onChange={(e) => {
                    const offsetX = Math.max(-400, Math.min(400, Number(e.target.value) || 0));
                    if (selectedCaption) {
                      updateCaption(selectedCaption.id, {
                        position: { ...selectedCaption.position, offsetX },
                      });
                    } else {
                      updateStyleSettings({
                        defaultPosition: { ...styleSettings.defaultPosition, offsetX },
                      });
                    }
                  }}
                />
              </div>
              <div>
                <Label>Offset Y (px)</Label>
                <Input
                  type="number"
                  min={-400}
                  max={400}
                  step={2}
                  value={selectedCaption?.position.offsetY ?? styleSettings.defaultPosition.offsetY}
                  onChange={(e) => {
                    const offsetY = Math.max(-400, Math.min(400, Number(e.target.value) || 0));
                    if (selectedCaption) {
                      updateCaption(selectedCaption.id, {
                        position: { ...selectedCaption.position, offsetY },
                      });
                    } else {
                      updateStyleSettings({
                        defaultPosition: { ...styleSettings.defaultPosition, offsetY },
                      });
                    }
                  }}
                />
              </div>
            </div>
            {selectedCaptionIds.length > 0 ? (
              <Button
                size="sm"
                variant="purple"
                className="w-full"
                onClick={() => {
                  applyTypographyToSelected(typo);
                  showToast("Applied current typography to selected caption(s)", "success");
                }}
              >
                Apply Typography to Selected ({selectedCaptionIds.length})
              </Button>
            ) : null}
          </div>
        </TabsContent>

        {/* TAB 4: EXPORT & RENDER */}
        <TabsContent value="export" className="space-y-4">
          <div className="rounded-xl border border-[#2C2D31] bg-[#18191C] p-3.5 space-y-3">
            <div className="text-xs font-bold text-[#F4F4F5]">MP4 Video Render</div>

            <div>
              <Label>Output Filename</Label>
              <Input
                value={exportFilename}
                onChange={(e) => setExportFilename(e.target.value)}
                placeholder="my-captioned-video"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <Label>Resolution</Label>
                <Select
                  value={exportResolution}
                  onValueChange={(v) =>
                    setExportResolution(v as ExportSettings["resolution"])
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="original">Original</SelectItem>
                    <SelectItem value="1080p">1080p HD</SelectItem>
                    <SelectItem value="720p">720p Fast</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Aspect Ratio</Label>
                <Select
                  value={exportAspect}
                  onValueChange={(v) => setExportAspect(v as AspectRatio)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="original">Original</SelectItem>
                    <SelectItem value="9:16">9:16 Portrait</SelectItem>
                    <SelectItem value="16:9">16:9 Landscape</SelectItem>
                    <SelectItem value="1:1">1:1 Square</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Frame Rate</Label>
                <Select
                  value={String(exportFps)}
                  onValueChange={(v) => setExportFps(Number(v) as 24 | 30 | 60)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="24">24 fps</SelectItem>
                    <SelectItem value="30">30 fps</SelectItem>
                    <SelectItem value="60">60 fps</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Quality</Label>
                <Select
                  value={exportQuality}
                  onValueChange={(v) => setExportQuality(v as ExportSettings["quality"])}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="standard">Standard</SelectItem>
                    <SelectItem value="high">High (Recommended)</SelectItem>
                    <SelectItem value="ultra">Ultra</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#C8C9D0]">Preserve Original Audio</span>
                <Switch checked={preserveAudio} onCheckedChange={setPreserveAudio} />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#C8C9D0]">Burn Captions Into Video</span>
                <Switch checked={burnCaptions} onCheckedChange={setBurnCaptions} />
              </div>
            </div>

            <Button
              variant="primary"
              className="w-full"
              disabled={!video || isRendering}
              onClick={() =>
                onStartRender({
                  format: "mp4",
                  resolution: exportResolution,
                  aspectRatio: exportAspect,
                  fps: exportFps,
                  quality: exportQuality,
                  filename: exportFilename,
                  preserveAudio,
                  showCaptions: burnCaptions,
                })
              }
              data-testid="start-render-btn"
            >
              {isRendering ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Rendering... {renderJob?.progress ?? 0}%
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" />
                  Render MP4 Video
                </>
              )}
            </Button>

            {renderJob ? (
              <div className="rounded-lg border border-[#2C2D31] bg-[#121316] p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-[#E4E4E7] truncate">
                    {renderJob.error || renderJob.message || renderJob.stage}
                  </span>
                  <span className="font-mono text-[#D3F36B] shrink-0">
                    {renderJob.progress}%
                  </span>
                </div>
                {renderJob.etaSeconds && isRendering ? (
                  <div className="text-[10px] text-[#92939C]">
                    Est. remaining: ~{renderJob.etaSeconds}s
                  </div>
                ) : null}
                <div className="h-1.5 rounded-full bg-[#2C2D31] overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      renderJob.status === "failed" ? "bg-red-500" : "bg-[#D3F36B]"
                    }`}
                    style={{ width: `${renderJob.progress}%` }}
                  />
                </div>
                {isRendering ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full h-7 text-[10px]"
                    onClick={() => onCancelJob(renderJob.id)}
                  >
                    <Square className="h-3 w-3 mr-1" />
                    Cancel Render
                  </Button>
                ) : null}
                {renderJob.status === "failed" ? (
                  <Button
                    variant="default"
                    size="sm"
                    className="w-full h-7 text-[10px]"
                    onClick={() => onRetryJob(renderJob.id)}
                  >
                    <RefreshCw className="h-3 w-3 mr-1" />
                    Retry Render
                  </Button>
                ) : null}
                {renderJob.status === "completed" ? (
                  <a
                    href={`/api/jobs/${renderJob.id}/download`}
                    className="flex items-center justify-center gap-1.5 w-full h-8 rounded-lg bg-[#D3F36B] text-[#141610] text-xs font-bold hover:bg-[#E0FF88]"
                    data-testid="download-mp4-link"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Rendered MP4
                  </a>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Subtitle & Project Backup Exports */}
          <div className="rounded-xl border border-[#2C2D31] bg-[#18191C] p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-[#F4F4F5]">Subtitles &amp; Backup</div>
            <div className="grid grid-cols-3 gap-2">
              <a
                href={`/api/projects/${projectId}/export/srt`}
                className="inline-flex items-center justify-center gap-1 h-8 rounded-lg border border-[#2C2D31] bg-[#202125] text-[11px] font-semibold hover:border-[#D3F36B]/70"
                data-testid="export-srt-link"
              >
                <FileText className="h-3 w-3 text-[#D3F36B]" />
                SRT
              </a>
              <a
                href={`/api/projects/${projectId}/export/vtt`}
                className="inline-flex items-center justify-center gap-1 h-8 rounded-lg border border-[#2C2D31] bg-[#202125] text-[11px] font-semibold hover:border-[#A68AFF]/70"
                data-testid="export-vtt-link"
              >
                <FileText className="h-3 w-3 text-[#A68AFF]" />
                VTT
              </a>
              <a
                href={`/api/projects/${projectId}/export/json`}
                className="inline-flex items-center justify-center gap-1 h-8 rounded-lg border border-[#2C2D31] bg-[#202125] text-[11px] font-semibold hover:border-[#494A52]"
                data-testid="export-json-link"
              >
                <Download className="h-3 w-3" />
                JSON
              </a>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </aside>
  );
};

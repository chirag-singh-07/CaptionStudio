"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import {
  Eye,
  EyeOff,
  Maximize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CaptionComposition, type CaptionCompositionProps } from "@/features/rendering/CaptionComposition";
import { computeOutputDimensions } from "@/features/rendering/dimensions";
import { formatTimecode } from "@/lib/utils";
import { useEditorStore } from "@/stores/editor-store";
import type { AspectRatio } from "@/types/project";

interface VideoPreviewStageProps {
  projectId: string;
}

export const VideoPreviewStage: React.FC<VideoPreviewStageProps> = ({ projectId }) => {
  const playerRef = useRef<PlayerRef>(null);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const frameBoxRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    captionId: string;
    pointerId: number;
  } | null>(null);

  const [previewQuality, setPreviewQuality] = useState<"standard" | "draft">("standard");
  const isSeekingFromStoreRef = useRef(false);

  const video = useEditorStore((s) => s.video);
  const captions = useEditorStore((s) => s.captions);
  const styleSettings = useEditorStore((s) => s.styleSettings);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const activeCaptionId = useEditorStore((s) => s.activeCaptionId);
  const currentTime = useEditorStore((s) => s.currentTime);
  const duration = useEditorStore((s) => s.duration);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const volume = useEditorStore((s) => s.volume);
  const muted = useEditorStore((s) => s.muted);
  const playbackRate = useEditorStore((s) => s.playbackRate);
  const showCaptions = useEditorStore((s) => s.showCaptions);

  const setAspectRatio = useEditorStore((s) => s.setAspectRatio);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setVolume = useEditorStore((s) => s.setVolume);
  const setMuted = useEditorStore((s) => s.setMuted);
  const setPlaybackRate = useEditorStore((s) => s.setPlaybackRate);
  const setShowCaptions = useEditorStore((s) => s.setShowCaptions);
  const updateCaption = useEditorStore((s) => s.updateCaption);
  const selectCaption = useEditorStore((s) => s.selectCaption);
  const pushHistory = useEditorStore((s) => s.pushHistory);

  const fps = 30;
  const effectiveDuration = Math.max(
    video?.duration || 0,
    captions.reduce((m, c) => Math.max(m, c.end), 0),
    duration,
    10
  );
  const durationInFrames = Math.max(1, Math.ceil(effectiveDuration * fps));

  const { width: compWidth, height: compHeight } = useMemo(
    () =>
      computeOutputDimensions(
        aspectRatio,
        previewQuality === "draft" ? "720p" : "1080p",
        video
      ),
    [aspectRatio, previewQuality, video]
  );

  const videoSrc = video
    ? `/api/projects/${projectId}/video/stream?v=${encodeURIComponent(video.filename)}`
    : "";

  // Sync Remotion Player events -> Zustand
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    const onFrameUpdate = (e: { detail: { frame: number } }) => {
      const nextTime = e.detail.frame / fps;
      isSeekingFromStoreRef.current = true;
      setCurrentTime(nextTime);
      setTimeout(() => {
        isSeekingFromStoreRef.current = false;
      }, 0);
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => setIsPlaying(false);

    player.addEventListener("frameupdate", onFrameUpdate);
    player.addEventListener("play", onPlay);
    player.addEventListener("pause", onPause);
    player.addEventListener("ended", onEnded);

    return () => {
      player.removeEventListener("frameupdate", onFrameUpdate);
      player.removeEventListener("play", onPlay);
      player.removeEventListener("pause", onPause);
      player.removeEventListener("ended", onEnded);
    };
  }, [setCurrentTime, setIsPlaying, videoSrc]);

  // Sync Zustand play/pause -> Remotion Player
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    if (isPlaying && !player.isPlaying()) {
      player.play();
    } else if (!isPlaying && player.isPlaying()) {
      player.pause();
    }
  }, [isPlaying]);

  // Sync external seeks (from timeline or transcript clicks) -> Remotion Player
  useEffect(() => {
    const player = playerRef.current;
    if (!player || isSeekingFromStoreRef.current) return;
    const targetFrame = Math.min(durationInFrames - 1, Math.max(0, Math.round(currentTime * fps)));
    const playerFrame = player.getCurrentFrame();
    if (Math.abs(playerFrame - targetFrame) > 1) {
      player.seekTo(targetFrame);
    }
  }, [currentTime, durationInFrames]);

  const handleCaptionPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    captionId: string
  ) => {
    e.stopPropagation();
    e.preventDefault();
    selectCaption(captionId, false);
    pushHistory();
    dragStateRef.current = {
      captionId,
      pointerId: e.pointerId,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      const box = frameBoxRef.current;
      if (!drag || !box || drag.pointerId !== e.pointerId) return;
      const rect = box.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const xPct = Math.round(Math.max(8, Math.min(92, ((e.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
      const yPct = Math.round(Math.max(8, Math.min(92, ((e.clientY - rect.top) / rect.height) * 100)) * 10) / 10;

      const target = useEditorStore.getState().captions.find((c) => c.id === drag.captionId);
      if (target) {
        updateCaption(
          drag.captionId,
          { position: { ...target.position, x: xPct, y: yPct } },
          false
        );
      }
    };

    const onUp = (e: PointerEvent) => {
      if (dragStateRef.current && dragStateRef.current.pointerId === e.pointerId) {
        dragStateRef.current = null;
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [updateCaption]);

  function toggleFullscreen() {
    if (!stageContainerRef.current) return;
    if (!document.fullscreenElement) {
      void stageContainerRef.current.requestFullscreen().catch(() => {});
    } else {
      void document.exitFullscreen().catch(() => {});
    }
  }

  const inputProps: CaptionCompositionProps = useMemo(
    () => ({
      videoSrc,
      captions,
      styleSettings,
      showCaptions,
      selectedCaptionId: activeCaptionId,
      volume,
      muted,
      isRendering: false,
      interactive: true,
      onPointerDownCaption: handleCaptionPointerDown,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [videoSrc, captions, styleSettings, showCaptions, activeCaptionId, volume, muted]
  );

  const stageAspectStyle: React.CSSProperties =
    compHeight > compWidth
      ? { height: "min(56vh, 580px)", aspectRatio: `${compWidth} / ${compHeight}` }
      : compWidth === compHeight
        ? { height: "min(54vh, 520px)", aspectRatio: "1 / 1" }
        : { width: "100%", maxWidth: "780px", aspectRatio: `${compWidth} / ${compHeight}`, maxHeight: "54vh" };

  return (
    <div ref={stageContainerRef} className="w-full flex flex-col items-center">
      {/* Header row */}
      <div className="w-full max-w-[820px] flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <div className="text-[13px] font-bold text-[#F4F4F5]">Preview Stage</div>
          <div className="text-[10px] text-[#92939C]">
            Drag captions directly on the frame to reposition · real-time Remotion composition
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Select
            value={previewQuality}
            onValueChange={(v) => setPreviewQuality(v as "standard" | "draft")}
          >
            <SelectTrigger className="w-[105px] h-7 text-[11px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="standard">HD Preview</SelectItem>
              <SelectItem value="draft">Fast Draft</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={aspectRatio}
            onValueChange={(v) => setAspectRatio(v as AspectRatio)}
          >
            <SelectTrigger className="w-[140px] h-7 text-[11px]" data-testid="aspect-ratio-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="9:16">9:16 Portrait</SelectItem>
              <SelectItem value="16:9">16:9 Landscape</SelectItem>
              <SelectItem value="1:1">1:1 Square</SelectItem>
              <SelectItem value="original">Original Ratio</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Stage area */}
      <div className="w-full max-w-[820px] min-h-[300px] rounded-xl border border-[#34353B] studio-stage-grid grid place-items-center p-3 overflow-hidden">
        {!video ? (
          <div className="max-w-xs py-12 px-6 text-center">
            <div className="w-11 h-11 rounded-full border border-[#2C2D31] bg-[#18191C] text-[#D3F36B] grid place-items-center mx-auto mb-3">
              <Play className="h-4 w-4 ml-0.5" />
            </div>
            <div className="text-xs font-bold text-[#E4E4E7] mb-1">Your video preview</div>
            <p className="text-[11px] text-[#84858D] leading-relaxed">
              Upload a clip on the left sidebar to preview animated captions, karaoke highlights,
              and custom aspect ratios here.
            </p>
          </div>
        ) : (
          <div
            ref={frameBoxRef}
            className="relative rounded-lg overflow-hidden bg-[#090A0B] shadow-2xl border border-[#2C2D31]"
            style={stageAspectStyle}
          >
            <Player
              ref={playerRef}
              component={CaptionComposition as unknown as React.ComponentType<Record<string, unknown>>}
              inputProps={inputProps as unknown as Record<string, unknown>}
              durationInFrames={durationInFrames}
              compositionWidth={compWidth}
              compositionHeight={compHeight}
              fps={fps}
              playbackRate={playbackRate}
              style={{ width: "100%", height: "100%" }}
              controls={false}
              clickToPlay={false}
              spaceKeyToPlayOrPause={false}
            />
          </div>
        )}
      </div>

      {/* Transport controls */}
      <div className="w-full max-w-[820px] mt-3 rounded-xl border border-[#33343A] bg-[#1C1D21] px-3.5 py-2.5 space-y-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={!video}
            onClick={() => setIsPlaying(!isPlaying)}
            aria-label={isPlaying ? "Pause" : "Play"}
            className="w-8 h-8 rounded-full border border-[#44454C] bg-[#28292E] text-[#D3F36B] grid place-items-center hover:border-[#D3F36B]/70 disabled:opacity-40 cursor-pointer shrink-0"
            data-testid="play-pause-btn"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
          </button>

          <input
            type="range"
            min={0}
            max={effectiveDuration}
            step={0.02}
            value={Math.min(effectiveDuration, currentTime)}
            disabled={!video}
            onChange={(e) => {
              const t = Number(e.target.value);
              setCurrentTime(t);
              if (playerRef.current) {
                playerRef.current.seekTo(Math.round(t * fps));
              }
            }}
            aria-label="Seek video timeline"
            className="flex-1 h-1.5 accent-[#D3F36B] cursor-pointer"
          />

          <span className="text-[11px] font-mono text-[#C8C9D0] min-w-[92px] text-right tabular-nums">
            {formatTimecode(currentTime)} / {formatTimecode(effectiveDuration)}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#292A30] text-[11px] text-[#92939C]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMuted(!muted)}
              aria-label={muted ? "Unmute" : "Mute"}
              className="p-1 rounded hover:bg-[#25262B] hover:text-[#F4F4F5] cursor-pointer"
            >
              {muted || volume === 0 ? (
                <VolumeX className="h-3.5 w-3.5 text-red-400" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                if (v > 0 && muted) setMuted(false);
              }}
              aria-label="Volume"
              className="w-16 h-1 accent-[#D3F36B] cursor-pointer"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={playbackRate}
              onChange={(e) => setPlaybackRate(Number(e.target.value))}
              aria-label="Playback speed"
              className="h-6 rounded border border-[#2C2D31] bg-[#202125] px-1.5 text-[10px] text-[#E4E4E7] cursor-pointer"
            >
              <option value={0.5}>0.5×</option>
              <option value={1}>1.0×</option>
              <option value={1.25}>1.25×</option>
              <option value={1.5}>1.5×</option>
              <option value={2}>2.0×</option>
            </select>

            <button
              type="button"
              onClick={() => setShowCaptions(!showCaptions)}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] border cursor-pointer ${
                showCaptions
                  ? "border-[#546330] bg-[#212618] text-[#D3F36B]"
                  : "border-[#2C2D31] bg-[#202125] text-[#92939C]"
              }`}
            >
              {showCaptions ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              Captions {showCaptions ? "On" : "Off"}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              title="Fullscreen stage"
              aria-label="Fullscreen preview"
              className="p-1 rounded hover:bg-[#25262B] hover:text-[#F4F4F5] cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

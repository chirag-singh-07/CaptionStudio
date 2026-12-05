"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { formatTimecode } from "@/lib/utils";
import { useEditorStore } from "@/stores/editor-store";

interface InteractiveTimelineProps {
  onFocusCaptionText?: (captionId: string) => void;
}

type DragMode = "move" | "start" | "end" | "scrub";

interface DragState {
  pointerId: number;
  mode: DragMode;
  captionId?: string;
  initialX: number;
  initialStart: number;
  initialEnd: number;
  moved: boolean;
}

export const InteractiveTimeline: React.FC<InteractiveTimelineProps> = ({
  onFocusCaptionText,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);

  const captions = useEditorStore((s) => s.captions);
  const video = useEditorStore((s) => s.video);
  const duration = useEditorStore((s) => s.duration);
  const currentTime = useEditorStore((s) => s.currentTime);
  const timelineZoom = useEditorStore((s) => s.timelineZoom);
  const selectedCaptionIds = useEditorStore((s) => s.selectedCaptionIds);
  const activeCaptionId = useEditorStore((s) => s.activeCaptionId);

  const setTimelineZoom = useEditorStore((s) => s.setTimelineZoom);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const selectCaption = useEditorStore((s) => s.selectCaption);
  const pushHistory = useEditorStore((s) => s.pushHistory);
  const updateCaptionTimes = useEditorStore((s) => s.updateCaptionTimes);

  const timelineDuration = useMemo(() => {
    const capMax = captions.reduce((m, c) => Math.max(m, c.end), 0);
    return Math.max(video?.duration || 0, capMax, duration, 30);
  }, [captions, video, duration]);

  const contentWidth = Math.max(640, Math.ceil(timelineDuration * timelineZoom));

  const ticks = useMemo(() => {
    const options = [1, 2, 5, 10, 15, 30, 60, 120, 300];
    const minTick = Math.max(95 / timelineZoom, timelineDuration / 90);
    const step = options.find((s) => s >= minTick) ?? 300;
    const list: number[] = [];
    for (let t = 0; t <= timelineDuration; t += step) {
      list.push(t);
    }
    return list;
  }, [timelineDuration, timelineZoom]);

  function snapTime(rawTime: number, excludeCaptionId?: string): number {
    const thresholdSec = 8 / timelineZoom;
    const candidates: number[] = [0, currentTime, timelineDuration];
    for (const c of captions) {
      if (c.id === excludeCaptionId) continue;
      candidates.push(c.start, c.end);
    }
    let best = rawTime;
    let bestDist = thresholdSec;
    for (const cand of candidates) {
      const dist = Math.abs(rawTime - cand);
      if (dist < bestDist) {
        bestDist = dist;
        best = cand;
      }
    }
    return Math.round(best * 100) / 100;
  }

  function seekFromPointer(clientX: number) {
    const el = contentRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, clientX - rect.left);
    const t = Math.min(timelineDuration, x / timelineZoom);
    setCurrentTime(Math.round(t * 100) / 100);
  }

  useEffect(() => {
    if (!dragState) return;

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== dragState.pointerId) return;

      if (dragState.mode === "scrub") {
        seekFromPointer(e.clientX);
        return;
      }

      const capId = dragState.captionId;
      if (!capId) return;
      const dx = e.clientX - dragState.initialX;
      if (Math.abs(dx) >= 3 && !dragState.moved) {
        pushHistory();
        setDragState((prev) => (prev ? { ...prev, moved: true } : null));
      }

      const deltaSec = dx / timelineZoom;
      const round = (v: number) => Math.round(v * 100) / 100;

      if (dragState.mode === "move") {
        const len = dragState.initialEnd - dragState.initialStart;
        const rawStart = Math.min(
          Math.max(0, timelineDuration - len),
          Math.max(0, dragState.initialStart + deltaSec)
        );
        const snappedStart = snapTime(rawStart, capId);
        const finalStart = round(Math.min(Math.max(0, timelineDuration - len), Math.max(0, snappedStart)));
        updateCaptionTimes(capId, finalStart, round(finalStart + len), false);
      } else if (dragState.mode === "start") {
        const rawStart = Math.min(
          dragState.initialEnd - 0.15,
          Math.max(0, dragState.initialStart + deltaSec)
        );
        const snapped = snapTime(rawStart, capId);
        const finalStart = round(Math.min(dragState.initialEnd - 0.15, Math.max(0, snapped)));
        updateCaptionTimes(capId, finalStart, dragState.initialEnd, false);
      } else if (dragState.mode === "end") {
        const rawEnd = Math.max(
          dragState.initialStart + 0.15,
          Math.min(timelineDuration, dragState.initialEnd + deltaSec)
        );
        const snapped = snapTime(rawEnd, capId);
        const finalEnd = round(
          Math.max(dragState.initialStart + 0.15, Math.min(timelineDuration, snapped))
        );
        updateCaptionTimes(capId, dragState.initialStart, finalEnd, false);
      }
    };

    const onUp = (e: PointerEvent) => {
      if (e.pointerId === dragState.pointerId) {
        setDragState(null);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragState, timelineDuration, timelineZoom]);

  function changeZoom(delta: number) {
    const scroller = scrollRef.current;
    const nextZoom = Math.max(15, Math.min(200, timelineZoom + delta));
    if (scroller) {
      const centerSec = (scroller.scrollLeft + scroller.clientWidth / 2) / timelineZoom;
      setTimelineZoom(nextZoom);
      requestAnimationFrame(() => {
        scroller.scrollLeft = centerSec * nextZoom - scroller.clientWidth / 2;
      });
    } else {
      setTimelineZoom(nextZoom);
    }
  }

  return (
    <div className="w-full max-w-[820px] mt-3 rounded-xl border border-[#33343A] bg-[#1C1D21] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div>
          <div className="text-[11px] font-bold text-[#DEDEE2]">Caption Timeline</div>
          <div className="text-[10px] text-[#777881]">
            Drag clips to move · trim edges · double-click to edit · Shift/Ctrl+click multi-select
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-[#85868E] mr-1">Zoom</span>
          <button
            type="button"
            onClick={() => changeZoom(-15)}
            aria-label="Zoom out timeline"
            className="w-6 h-6 rounded border border-[#3A3B42] bg-[#25262B] grid place-items-center hover:border-[#777D58] hover:text-[#D3F36B] cursor-pointer"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="min-w-[50px] text-center text-[10px] font-mono text-[#9C9DA5]">
            {Math.round(timelineZoom)} px/s
          </span>
          <button
            type="button"
            onClick={() => changeZoom(15)}
            aria-label="Zoom in timeline"
            className="w-6 h-6 rounded border border-[#3A3B42] bg-[#25262B] grid place-items-center hover:border-[#777D58] hover:text-[#D3F36B] cursor-pointer"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="overflow-x-auto overflow-y-hidden rounded-lg border border-[#303137] bg-[#18191D]"
      >
        <div
          ref={contentRef}
          className="relative select-none"
          style={{ width: `${contentWidth}px`, minWidth: "100%" }}
          onPointerDown={(e) => {
            const target = e.target as HTMLElement;
            if (target.closest("[data-clip-id]")) return;
            seekFromPointer(e.clientX);
            setDragState({
              pointerId: e.pointerId,
              mode: "scrub",
              initialX: e.clientX,
              initialStart: 0,
              initialEnd: 0,
              moved: false,
            });
          }}
        >
          {/* Time Ruler */}
          <svg
            width={contentWidth}
            height={26}
            className="block border-b border-[#34353B] bg-[#1A1B1F]"
          >
            {ticks.map((sec) => {
              const x = sec * timelineZoom;
              return (
                <g key={sec}>
                  <line x1={x} y1={0} x2={x} y2={26} stroke="#414249" strokeWidth={1} />
                  <text
                    x={x + 5}
                    y={15}
                    fill="#85868F"
                    fontSize={9}
                    fontFamily="monospace"
                  >
                    {formatTimecode(sec)}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Caption Track */}
          <div
            className="relative h-14 bg-[#202125]"
            style={{
              backgroundImage: "linear-gradient(to right, #2B2C32 1px, transparent 1px)",
              backgroundSize: `${timelineZoom * 5}px 100%`,
            }}
          >
            {captions.length === 0 ? (
              <div className="absolute inset-0 grid place-items-center text-[11px] text-[#777881] pointer-events-none">
                Add or transcribe captions to arrange them on the timeline
              </div>
            ) : (
              captions.map((caption) => {
                const left = caption.start * timelineZoom;
                const width = Math.max(16, (caption.end - caption.start) * timelineZoom);
                const isSelected = selectedCaptionIds.includes(caption.id);
                const isPrimary = activeCaptionId === caption.id;
                const isAtPlayhead = currentTime >= caption.start && currentTime <= caption.end;

                return (
                  <div
                    key={caption.id}
                    data-clip-id={caption.id}
                    title={`${formatTimecode(caption.start, true)} – ${formatTimecode(caption.end, true)} · ${caption.text}`}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      selectCaption(caption.id, false);
                      onFocusCaptionText?.(caption.id);
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const multi = e.ctrlKey || e.metaKey || e.shiftKey;
                      selectCaption(caption.id, multi);
                      if (!multi) setCurrentTime(caption.start);

                      const edge = (e.target as HTMLElement).dataset.edge as
                        | "start"
                        | "end"
                        | undefined;
                      setDragState({
                        pointerId: e.pointerId,
                        mode: edge ?? "move",
                        captionId: caption.id,
                        initialX: e.clientX,
                        initialStart: caption.start,
                        initialEnd: caption.end,
                        moved: false,
                      });
                    }}
                    style={{ left: `${left}px`, width: `${width}px` }}
                    className={`absolute top-2.5 h-9 rounded-md border overflow-hidden cursor-grab active:cursor-grabbing transition-shadow ${
                      isPrimary || isAtPlayhead
                        ? "border-[#D3F36B] bg-gradient-to-r from-[#6A52AD] to-[#4A3B80] shadow-[0_0_0_1px_rgba(211,243,107,0.35)]"
                        : isSelected
                          ? "border-[#A68AFF] bg-gradient-to-r from-[#614C9E] to-[#463775]"
                          : "border-[#7765BD] bg-gradient-to-r from-[#59468D] to-[#40366D] hover:border-[#B39AFF]"
                    }`}
                  >
                    <span
                      data-edge="start"
                      className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-[#D3F36B]/40 z-10"
                    />
                    <span className="block px-2.5 py-2 text-[10px] font-medium text-[#F0ECFF] truncate pointer-events-none">
                      {caption.text || "Empty caption"}
                    </span>
                    <span
                      data-edge="end"
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-[#D3F36B]/40 z-10"
                    />
                  </div>
                );
              })
            )}
          </div>

          {/* Playhead */}
          <div
            className="absolute top-0 bottom-0 w-[1.5px] bg-[#D3F36B] pointer-events-none z-20"
            style={{ left: `${currentTime * timelineZoom}px` }}
          >
            <div className="w-2.5 h-2.5 rounded-full bg-[#D3F36B] -ml-[4.25px] mt-[21px] shadow" />
          </div>
        </div>
      </div>
    </div>
  );
};

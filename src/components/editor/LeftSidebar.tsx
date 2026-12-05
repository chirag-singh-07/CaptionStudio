"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  FileAudio,
  Film,
  Languages,
  Loader2,
  Merge,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { formatBytes, formatTimecode } from "@/lib/utils";
import { useEditorStore } from "@/stores/editor-store";
import type { JobRecord } from "@/types/job";
import type { TranscriptionLanguage } from "@/types/project";

interface LeftSidebarProps {
  projectId: string;
  transcriptionJob: JobRecord | null;
  onStartTranscription: (language: TranscriptionLanguage) => Promise<void>;
  onCancelJob: (jobId: string) => Promise<void>;
  onRetryJob: (jobId: string) => Promise<void>;
  focusCaptionIdRef?: React.MutableRefObject<((id: string) => void) | null>;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  projectId,
  transcriptionJob,
  onStartTranscription,
  onCancelJob,
  onRetryJob,
  focusCaptionIdRef,
}) => {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textAreaRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map());
  const [isDragging, setIsDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [expandedWordsId, setExpandedWordsId] = useState<string | null>(null);

  const video = useEditorStore((s) => s.video);
  const language = useEditorStore((s) => s.language);
  const detectedLanguage = useEditorStore((s) => s.detectedLanguage);
  const captions = useEditorStore((s) => s.captions);
  const selectedCaptionIds = useEditorStore((s) => s.selectedCaptionIds);
  const activeCaptionId = useEditorStore((s) => s.activeCaptionId);
  const currentTime = useEditorStore((s) => s.currentTime);
  const searchQuery = useEditorStore((s) => s.searchQuery);

  const setVideo = useEditorStore((s) => s.setVideo);
  const setLanguage = useEditorStore((s) => s.setLanguage);
  const setSearchQuery = useEditorStore((s) => s.setSearchQuery);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const selectCaption = useEditorStore((s) => s.selectCaption);
  const addCaptionAt = useEditorStore((s) => s.addCaptionAt);
  const updateCaptionText = useEditorStore((s) => s.updateCaptionText);
  const updateCaptionTimes = useEditorStore((s) => s.updateCaptionTimes);
  const updateWordTiming = useEditorStore((s) => s.updateWordTiming);
  const splitCaption = useEditorStore((s) => s.splitCaption);
  const mergeSelectedCaptions = useEditorStore((s) => s.mergeSelectedCaptions);
  const duplicateCaption = useEditorStore((s) => s.duplicateCaption);
  const moveCaptionOrder = useEditorStore((s) => s.moveCaptionOrder);
  const deleteCaptions = useEditorStore((s) => s.deleteCaptions);

  useEffect(() => {
    if (!focusCaptionIdRef) return;
    focusCaptionIdRef.current = (id: string) => {
      const el = textAreaRefs.current.get(id);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.focus();
        el.select();
      }
    };
  }, [focusCaptionIdRef]);

  async function uploadVideoFile(file: File | undefined) {
    if (!file) return;
    setUploadProgress(0);

    try {
      const formData = new FormData();
      formData.append("video", file);

      const response = await new Promise<{ project: { video: typeof video }; video: typeof video }>(
        (resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("POST", `/api/projects/${projectId}/video`);

          xhr.upload.onprogress = (evt) => {
            if (evt.lengthComputable) {
              setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
            }
          };

          xhr.onload = () => {
            try {
              const json = JSON.parse(xhr.responseText);
              if (xhr.status >= 200 && xhr.status < 300) {
                resolve(json);
              } else {
                reject(new Error(json.error || `Upload failed (${xhr.status})`));
              }
            } catch {
              reject(new Error("Invalid response from upload server"));
            }
          };

          xhr.onerror = () => reject(new Error("Network error during video upload"));
          xhr.send(formData);
        }
      );

      setVideo(response.video);
      showToast("Video uploaded and metadata analyzed", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to upload video", "error");
    } finally {
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleRemoveVideo() {
    try {
      const res = await fetch(`/api/projects/${projectId}/video`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to remove video");
      setVideo(null);
      showToast("Video removed from project", "info");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not remove video", "error");
    }
  }

  const isTranscribing =
    transcriptionJob?.status === "queued" || transcriptionJob?.status === "processing";

  const filteredCaptions = searchQuery.trim()
    ? captions.filter((c) => c.text.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : captions;

  return (
    <aside className="bg-[#151619] border-r border-[#2C2D31] flex flex-col min-h-0 overflow-y-auto p-4 gap-5">
      {/* 01 / UPLOAD */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <span className="text-[10px] font-bold tracking-[1.1px] uppercase text-[#A4A4AC]">
            Your Video
          </span>
          <span className="text-[10px] text-[#6F7078] font-semibold">01 / Media</span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="video/*,.mp4,.mov,.webm,.mkv,.m4v"
          className="hidden"
          onChange={(e) => uploadVideoFile(e.target.files?.[0])}
          data-testid="video-file-input"
        />

        {!video ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              uploadVideoFile(e.dataTransfer.files?.[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`rounded-xl border border-dashed p-5 text-center cursor-pointer transition-colors ${
              isDragging
                ? "border-[#D3F36B] bg-[#20221B]"
                : "border-[#45464D] bg-[#1B1C20] hover:border-[#D3F36B]/70"
            }`}
          >
            <div className="w-9 h-9 rounded-lg border border-[#393A40] bg-[#151619] text-[#D3F36B] grid place-items-center mx-auto mb-2.5">
              <Upload className="h-4 w-4" />
            </div>
            <div className="text-xs font-semibold text-[#F4F4F5]">Drop your video here</div>
            <div className="text-[10px] text-[#92939C] mt-1 leading-relaxed">
              Click to browse · MP4, MOV, WebM, MKV
              <br />
              Streamed directly to disk
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[#2C2D31] bg-[#1B1C20] p-3 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F4F4F5] truncate">
                  {video.originalName}
                </div>
                <div className="text-[10px] text-[#92939C] mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                  <span>
                    {video.width}×{video.height}
                  </span>
                  <span>·</span>
                  <span>{video.aspectRatio}</span>
                  <span>·</span>
                  <span>{formatTimecode(video.duration)}</span>
                  <span>·</span>
                  <span>{formatBytes(video.sizeBytes)}</span>
                </div>
              </div>
              <span
                className={`shrink-0 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                  video.hasAudio
                    ? "bg-[#2A2E1F] text-[#D3F36B]"
                    : "bg-[#2E1A1D] text-[#FCA5A5]"
                }`}
              >
                <FileAudio className="h-2.5 w-2.5" />
                {video.hasAudio ? "Audio" : "No Audio"}
              </span>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <Button
                variant="default"
                size="sm"
                className="flex-1"
                onClick={() => fileInputRef.current?.click()}
              >
                <Film className="h-3 w-3" />
                Replace
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="hover:text-red-400"
                onClick={handleRemoveVideo}
              >
                <Trash2 className="h-3 w-3" />
                Remove
              </Button>
            </div>
          </div>
        )}

        {uploadProgress !== null ? (
          <div className="mt-2.5 space-y-1">
            <div className="flex justify-between text-[10px] text-[#92939C]">
              <span>Uploading video...</span>
              <span className="font-mono text-[#D3F36B]">{uploadProgress}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#2C2D31] overflow-hidden">
              <div
                className="h-full bg-[#D3F36B] transition-all"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        ) : null}
      </section>

      <div className="h-px bg-[#2C2D31]" />

      {/* 02 / AI TRANSCRIPTION */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <span className="text-[10px] font-bold tracking-[1.1px] uppercase text-[#A4A4AC]">
            AI Transcription
          </span>
          <span className="text-[10px] text-[#6F7078] font-semibold">02 / Speech</span>
        </div>

        <div className="rounded-xl border border-[#30312C] bg-gradient-to-br from-[#22251C] to-[#1A1B1D] p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-[#F4F4F5]">
              <Sparkles className="h-3.5 w-3.5 text-[#D3F36B]" />
              Speech to Word Captions
            </div>
            {detectedLanguage ? (
              <span className="rounded bg-[#2A2E1F] px-1.5 py-0.5 text-[9px] font-semibold text-[#D3F36B]">
                {detectedLanguage}
              </span>
            ) : null}
          </div>

          <div>
            <Label className="text-[10px] flex items-center gap-1">
              <Languages className="h-3 w-3 text-[#A68AFF]" />
              Language Mode
            </Label>
            <Select
              value={language}
              onValueChange={(v) => setLanguage(v as TranscriptionLanguage)}
              disabled={isTranscribing}
            >
              <SelectTrigger data-testid="language-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Auto Detect</SelectItem>
                <SelectItem value="en">English</SelectItem>
                <SelectItem value="hinglish">Hinglish (Roman Hindi + Eng)</SelectItem>
                <SelectItem value="gu">Gujarati (ગુજરાતી)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Button
            variant="primary"
            className="w-full"
            disabled={!video || !video.hasAudio || isTranscribing}
            onClick={() => onStartTranscription(language)}
            data-testid="transcribe-btn"
          >
            {isTranscribing ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Transcribing... {transcriptionJob?.progress ?? 0}%
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                Auto-Transcribe Audio
              </>
            )}
          </Button>

          {transcriptionJob &&
          (isTranscribing || transcriptionJob.status === "failed") ? (
            <div className="rounded-lg border border-[#2C2D31] bg-[#141518] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="text-[#C8C9D0] truncate">
                  {transcriptionJob.error || transcriptionJob.message || transcriptionJob.stage}
                </span>
                <span className="font-mono text-[#D3F36B] shrink-0">
                  {transcriptionJob.progress}%
                </span>
              </div>
              {isTranscribing ? (
                <>
                  <div className="h-1 rounded-full bg-[#2C2D31] overflow-hidden">
                    <div
                      className="h-full bg-[#D3F36B] transition-all"
                      style={{ width: `${transcriptionJob.progress}%` }}
                    />
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full h-6 text-[10px]"
                    onClick={() => onCancelJob(transcriptionJob.id)}
                  >
                    <Square className="h-2.5 w-2.5 mr-1" />
                    Cancel Transcription
                  </Button>
                </>
              ) : (
                <Button
                  variant="default"
                  size="sm"
                  className="w-full h-7 text-[10px]"
                  onClick={() => onRetryJob(transcriptionJob.id)}
                >
                  <RefreshCw className="h-3 w-3 mr-1" />
                  Retry Failed Job
                </Button>
              )}
            </div>
          ) : null}
        </div>
      </section>

      <div className="h-px bg-[#2C2D31]" />

      {/* 03 / TRANSCRIPT & CAPTIONS */}
      <section className="flex-1 flex flex-col min-h-[260px]">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-[10px] font-bold tracking-[1.1px] uppercase text-[#A4A4AC]">
            Transcript
          </span>
          <span className="rounded px-2 py-0.5 bg-[#2A2E1F] text-[#D3F36B] text-[10px] font-semibold">
            {captions.length} {captions.length === 1 ? "line" : "lines"}
          </span>
        </div>

        <div className="relative mb-2.5">
          <Search className="h-3.5 w-3.5 text-[#6E7078] absolute left-2.5 top-2.5" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search captions..."
            className="pl-8 h-8 text-xs"
            data-testid="caption-search"
          />
        </div>

        {selectedCaptionIds.length >= 2 ? (
          <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border border-[#3E432C] bg-[#1F2218] px-2.5 py-1.5">
            <span className="text-[10px] text-[#D3F36B] font-semibold">
              {selectedCaptionIds.length} selected
            </span>
            <div className="flex items-center gap-1">
              <Button size="sm" variant="default" className="h-6 px-2 text-[10px]" onClick={mergeSelectedCaptions}>
                <Merge className="h-3 w-3" />
                Merge
              </Button>
              <Button
                size="sm"
                variant="danger"
                className="h-6 px-2 text-[10px]"
                onClick={() => deleteCaptions(selectedCaptionIds)}
              >
                <Trash2 className="h-3 w-3" />
                Delete
              </Button>
            </div>
          </div>
        ) : null}

        <div className="flex-1 space-y-2 overflow-y-auto pr-0.5">
          {filteredCaptions.length === 0 ? (
            <div className="rounded-xl border border-[#2C2D31] bg-[#18191C] p-4 text-center text-[11px] text-[#85858E] leading-relaxed">
              {captions.length === 0
                ? "No captions yet. Run Auto-Transcribe or add a caption line manually."
                : "No captions match your search."}
            </div>
          ) : (
            filteredCaptions.map((caption, idx) => {
              const isSelected = selectedCaptionIds.includes(caption.id);
              const isPrimary = activeCaptionId === caption.id;
              const isLiveActive = currentTime >= caption.start && currentTime <= caption.end;
              const showWords = expandedWordsId === caption.id;

              return (
                <div
                  key={caption.id}
                  onClick={(e) => {
                    selectCaption(caption.id, e.ctrlKey || e.metaKey || e.shiftKey);
                    setCurrentTime(caption.start);
                  }}
                  className={`rounded-xl border p-2.5 transition-colors cursor-pointer ${
                    isPrimary || isLiveActive
                      ? "border-[#747D50] bg-[#1C1E1A] shadow-[0_0_0_1px_rgba(211,243,107,0.2)]"
                      : isSelected
                        ? "border-[#A68AFF] bg-[#1B1A22]"
                        : "border-[#2C2D31] bg-[#18191C] hover:border-[#404148]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 mb-2">
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        value={Number(caption.start.toFixed(2))}
                        aria-label={`Caption ${idx + 1} start seconds`}
                        onChange={(e) =>
                          updateCaptionTimes(
                            caption.id,
                            Number(e.target.value) || 0,
                            caption.end,
                            true
                          )
                        }
                        className="w-14 h-6 rounded border border-[#2C2D31] bg-[#121316] px-1.5 text-[10px] font-mono text-[#D4D4DC] focus:border-[#D3F36B] focus:outline-none"
                      />
                      <span className="text-[10px] text-[#676870]">→</span>
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        value={Number(caption.end.toFixed(2))}
                        aria-label={`Caption ${idx + 1} end seconds`}
                        onChange={(e) =>
                          updateCaptionTimes(
                            caption.id,
                            caption.start,
                            Number(e.target.value) || caption.start + 0.5,
                            true
                          )
                        }
                        className="w-14 h-6 rounded border border-[#2C2D31] bg-[#121316] px-1.5 text-[10px] font-mono text-[#D4D4DC] focus:border-[#D3F36B] focus:outline-none"
                      />
                    </div>

                    <div
                      className="flex items-center gap-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        title="Split caption"
                        onClick={() => splitCaption(caption.id)}
                        className="p-1 rounded hover:bg-[#25262B] text-[#92939C] hover:text-[#D3F36B] cursor-pointer"
                      >
                        <Scissors className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Merge with next"
                        onClick={() => {
                          selectCaption(caption.id, false);
                          mergeSelectedCaptions();
                        }}
                        className="p-1 rounded hover:bg-[#25262B] text-[#92939C] hover:text-[#D3F36B] cursor-pointer"
                      >
                        <Merge className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Duplicate caption"
                        onClick={() => duplicateCaption(caption.id)}
                        className="p-1 rounded hover:bg-[#25262B] text-[#92939C] hover:text-[#F4F4F5] cursor-pointer"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Move earlier"
                        onClick={() => moveCaptionOrder(caption.id, -1)}
                        className="p-1 rounded hover:bg-[#25262B] text-[#92939C] hover:text-[#F4F4F5] cursor-pointer"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Move later"
                        onClick={() => moveCaptionOrder(caption.id, 1)}
                        className="p-1 rounded hover:bg-[#25262B] text-[#92939C] hover:text-[#F4F4F5] cursor-pointer"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Delete caption"
                        onClick={() => deleteCaptions([caption.id])}
                        className="p-1 rounded hover:bg-[#25262B] text-[#92939C] hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  <Textarea
                    ref={(el) => {
                      if (el) textAreaRefs.current.set(caption.id, el);
                      else textAreaRefs.current.delete(caption.id);
                    }}
                    value={caption.text}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => updateCaptionText(caption.id, e.target.value)}
                    rows={2}
                    className="min-h-[42px] bg-[#222328] border-transparent focus:border-[#747D50] text-xs leading-relaxed"
                    style={{ fontFamily: "var(--font-inter), 'Noto Sans Gujarati', sans-serif" }}
                  />

                  <div
                    className="mt-1.5 flex items-center justify-between"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedWordsId(showWords ? null : caption.id)
                      }
                      className="text-[10px] text-[#92939C] hover:text-[#A68AFF] cursor-pointer"
                    >
                      {showWords
                        ? "Hide word timings"
                        : `${caption.words.length} words · edit timing`}
                    </button>
                    <span className="text-[9px] text-[#6E7078]">{caption.animation}</span>
                  </div>

                  {showWords && caption.words.length > 0 ? (
                    <div
                      className="mt-2 pt-2 border-t border-[#2C2D31] space-y-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {caption.words.map((w, wIdx) => (
                        <div key={`${w.id}-${wIdx}`} className="flex items-center gap-1.5 text-[10px]">
                          <span className="flex-1 truncate text-[#E4E4E7] font-medium">
                            {w.text}
                          </span>
                          <input
                            type="number"
                            step="0.02"
                            value={Number(w.start.toFixed(2))}
                            onChange={(e) =>
                              updateWordTiming(
                                caption.id,
                                w.id,
                                Number(e.target.value) || w.start,
                                w.end
                              )
                            }
                            className="w-12 h-5 rounded border border-[#2C2D31] bg-[#121316] px-1 font-mono text-[9px]"
                          />
                          <input
                            type="number"
                            step="0.02"
                            value={Number(w.end.toFixed(2))}
                            onChange={(e) =>
                              updateWordTiming(
                                caption.id,
                                w.id,
                                w.start,
                                Number(e.target.value) || w.end
                              )
                            }
                            className="w-12 h-5 rounded border border-[#2C2D31] bg-[#121316] px-1 font-mono text-[9px]"
                          />
                          {wIdx > 0 ? (
                            <button
                              type="button"
                              title={`Split before "${w.text}"`}
                              onClick={() => splitCaption(caption.id, wIdx)}
                              className="text-[9px] text-[#A68AFF] hover:text-[#D3F36B] px-1 cursor-pointer"
                            >
                              Split
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>

        <Button
          variant="default"
          className="mt-3 w-full border-dashed border-[#383940] bg-transparent hover:border-[#72745E] hover:text-[#D3F36B]"
          onClick={() => addCaptionAt()}
          data-testid="add-caption-btn"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Caption Line
        </Button>
      </section>
    </aside>
  );
};

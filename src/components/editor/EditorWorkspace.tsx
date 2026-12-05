"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Download,
  Loader2,
  Redo2,
  Save,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import {
  clearRecoverySnapshot,
  getRecoverySnapshot,
  saveRecoverySnapshot,
  type EditorRecoverySnapshot,
} from "@/lib/storage/indexeddb";
import { useEditorStore } from "@/stores/editor-store";
import type { ExportSettings, JobRecord } from "@/types/job";
import type { ProjectData, TranscriptionLanguage } from "@/types/project";
import { LeftSidebar } from "./LeftSidebar";
import { RightSidebar } from "./RightSidebar";
import { VideoPreviewStage } from "../player/VideoPreviewStage";
import { InteractiveTimeline } from "../timeline/InteractiveTimeline";

interface EditorWorkspaceProps {
  initialProject: ProjectData;
  initialJobs: JobRecord[];
}

export const EditorWorkspace: React.FC<EditorWorkspaceProps> = ({
  initialProject,
  initialJobs,
}) => {
  const { showToast } = useToast();
  const focusCaptionIdRef = useRef<((id: string) => void) | null>(null);

  const hydrateProject = useEditorStore((s) => s.hydrateProject);
  const projectId = useEditorStore((s) => s.projectId);
  const projectName = useEditorStore((s) => s.projectName);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const language = useEditorStore((s) => s.language);
  const styleSettings = useEditorStore((s) => s.styleSettings);
  const captions = useEditorStore((s) => s.captions);
  const timelineZoom = useEditorStore((s) => s.timelineZoom);
  const isDirty = useEditorStore((s) => s.isDirty);
  const isSaving = useEditorStore((s) => s.isSaving);
  const historyPast = useEditorStore((s) => s.historyPast);
  const historyFuture = useEditorStore((s) => s.historyFuture);

  const setProjectName = useEditorStore((s) => s.setProjectName);
  const setSaving = useEditorStore((s) => s.setSaving);
  const markSaved = useEditorStore((s) => s.markSaved);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const replaceCaptions = useEditorStore((s) => s.replaceCaptions);

  const [transcriptionJob, setTranscriptionJob] = useState<JobRecord | null>(
    () => initialJobs.find((j) => j.type === "transcription") ?? null
  );
  const [renderJob, setRenderJob] = useState<JobRecord | null>(
    () => initialJobs.find((j) => j.type === "render") ?? null
  );
  const [recoveryCandidate, setRecoveryCandidate] = useState<EditorRecoverySnapshot | null>(null);

  useEffect(() => {
    hydrateProject(initialProject);
    void getRecoverySnapshot(initialProject.id).then((snap) => {
      if (snap && new Date(snap.savedAt).getTime() > new Date(initialProject.updatedAt).getTime() + 1500) {
        setRecoveryCandidate(snap);
      }
    });
  }, [initialProject, hydrateProject]);

  const saveProjectToServer = useCallback(
    async (manual = false) => {
      const state = useEditorStore.getState();
      if (!state.projectId) return;
      setSaving(true);
      try {
        const res = await fetch(`/api/projects/${state.projectId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: state.projectName,
            aspectRatio: state.aspectRatio,
            language: state.language,
            styleSettings: state.styleSettings,
            captions: state.captions,
            timelineZoom: state.timelineZoom,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Save failed");
        markSaved(data.project.updatedAt);
        await clearRecoverySnapshot(state.projectId);
        if (manual) showToast("Project saved", "success");
      } catch (err) {
        setSaving(false);
        if (manual) {
          showToast(err instanceof Error ? err.message : "Failed to save project", "error");
        }
      }
    },
    [markSaved, setSaving, showToast]
  );

  // IndexedDB recovery snapshot + debounced auto-save to SQLite
  useEffect(() => {
    if (!projectId || !isDirty) return;
    const savedAt = new Date().toISOString();
    void saveRecoverySnapshot({
      projectId,
      name: projectName,
      aspectRatio,
      language,
      styleSettings,
      captions,
      timelineZoom,
      savedAt,
    });

    const timer = setTimeout(() => {
      void saveProjectToServer(false);
    }, 1500);

    return () => clearTimeout(timer);
  }, [
    projectId,
    isDirty,
    projectName,
    aspectRatio,
    language,
    styleSettings,
    captions,
    timelineZoom,
    saveProjectToServer,
  ]);

  // Poll active transcription or render jobs
  useEffect(() => {
    const activeIds: string[] = [];
    if (transcriptionJob && (transcriptionJob.status === "queued" || transcriptionJob.status === "processing")) {
      activeIds.push(transcriptionJob.id);
    }
    if (renderJob && (renderJob.status === "queued" || renderJob.status === "processing")) {
      activeIds.push(renderJob.id);
    }
    if (!activeIds.length) return;

    const timer = setInterval(async () => {
      for (const jobId of activeIds) {
        try {
          const res = await fetch(`/api/jobs/${jobId}`, { cache: "no-store" });
          if (!res.ok) continue;
          const { job } = (await res.json()) as { job: JobRecord };
          if (job.type === "transcription") {
            setTranscriptionJob(job);
            if (job.status === "completed" && projectId) {
              const pRes = await fetch(`/api/projects/${projectId}`, { cache: "no-store" });
              if (pRes.ok) {
                const { project } = (await pRes.json()) as { project: ProjectData };
                replaceCaptions(project.captions, project.detectedLanguage);
                showToast(
                  `Transcription ready: ${project.captions.length} captions (${project.detectedLanguage ?? "detected"})`,
                  "success"
                );
              }
            } else if (job.status === "failed") {
              showToast(job.error || "Transcription failed", "error");
            }
          } else if (job.type === "render") {
            setRenderJob(job);
            if (job.status === "completed") {
              showToast("Video render completed! Ready to download MP4.", "success");
            } else if (job.status === "failed") {
              showToast(job.error || "Video rendering failed", "error");
            }
          }
        } catch {
          // ignore transient poll error
        }
      }
    }, 1200);

    return () => clearInterval(timer);
  }, [transcriptionJob, renderJob, projectId, replaceCaptions, showToast]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveProjectToServer(true);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        if (inInput) return;
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }

      if (inInput) return;

      const state = useEditorStore.getState();
      if (e.code === "Space") {
        e.preventDefault();
        state.setIsPlaying(!state.isPlaying);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (state.selectedCaptionIds.length) {
          e.preventDefault();
          state.deleteCaptions();
        }
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        const step = e.shiftKey ? 0.1 : 1;
        state.setCurrentTime(Math.max(0, state.currentTime - step));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        const step = e.shiftKey ? 0.1 : 1;
        state.setCurrentTime(Math.min(state.duration, state.currentTime + step));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo, saveProjectToServer]);

  async function handleStartTranscription(lang: TranscriptionLanguage) {
    if (!projectId) return;
    await saveProjectToServer(false);
    try {
      const res = await fetch(`/api/projects/${projectId}/transcribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: lang, maxWordsPerCaption: 6 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to start transcription");
      setTranscriptionJob(data.job);
      showToast("Transcription queued for processing", "info");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not queue transcription", "error");
    }
  }

  async function handleStartRender(settings: ExportSettings) {
    if (!projectId) return;
    await saveProjectToServer(false);
    try {
      const res = await fetch(`/api/projects/${projectId}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to start render");
      setRenderJob(data.job);
      showToast("Video render queued — progress will update live", "info");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not queue render", "error");
    }
  }

  async function handleCancelJob(jobId: string) {
    const res = await fetch(`/api/jobs/${jobId}/cancel`, { method: "POST" });
    if (res.ok) {
      const { job } = (await res.json()) as { job: JobRecord };
      if (job.type === "transcription") setTranscriptionJob(job);
      else setRenderJob(job);
      showToast("Job cancelled", "info");
    }
  }

  async function handleRetryJob(jobId: string) {
    const res = await fetch(`/api/jobs/${jobId}/retry`, { method: "POST" });
    if (res.ok) {
      const { job } = (await res.json()) as { job: JobRecord };
      if (job.type === "transcription") setTranscriptionJob(job);
      else setRenderJob(job);
      showToast("Job re-queued", "info");
    }
  }

  function applyRecoverySnapshot() {
    if (!recoveryCandidate) return;
    hydrateProject({
      ...initialProject,
      name: recoveryCandidate.name,
      aspectRatio: recoveryCandidate.aspectRatio,
      language: recoveryCandidate.language,
      styleSettings: recoveryCandidate.styleSettings,
      captions: recoveryCandidate.captions,
      timelineZoom: recoveryCandidate.timelineZoom,
    });
    useEditorStore.setState({ isDirty: true });
    setRecoveryCandidate(null);
    showToast("Recovered unsaved local edits", "success");
  }

  if (!projectId) {
    return (
      <div className="min-h-screen bg-[#101113] grid place-items-center text-xs text-[#92939C]">
        Loading Caption Studio editor...
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen bg-[#101113] text-[#F4F4F5] flex flex-col lg:overflow-hidden">
      {/* Top Bar */}
      <header className="h-[62px] shrink-0 border-b border-[#2C2D31] bg-[#141518] px-4 md:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C2D31] bg-[#1D1E23] px-2.5 py-1.5 text-xs text-[#C8C9D0] hover:border-[#494A52] hover:text-[#F4F4F5]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Projects</span>
          </Link>

          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-[#D3F36B] text-[#141610] grid place-items-center font-black text-sm shrink-0">
              ✳
            </span>
            <input
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              aria-label="Project name"
              className="bg-transparent border border-transparent hover:border-[#2C2D31] focus:border-[#D3F36B]/70 focus:bg-[#1B1C20] rounded-md px-2 py-1 text-xs font-bold text-[#F4F4F5] focus:outline-none truncate max-w-[160px] sm:max-w-[240px]"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden md:flex items-center gap-1.5 text-[11px] text-[#92939C] mr-1">
            {isSaving ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin text-[#D3F36B]" />
                <span>Saving...</span>
              </>
            ) : isDirty ? (
              <>
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                <span>Unsaved changes</span>
              </>
            ) : (
              <>
                <Check className="h-3 w-3 text-[#D3F36B]" />
                <span>Saved locally</span>
              </>
            )}
          </div>

          <Button
            variant="ghost"
            size="icon"
            disabled={!historyPast.length}
            onClick={undo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            disabled={!historyFuture.length}
            onClick={redo}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </Button>

          <Button
            variant="default"
            size="sm"
            onClick={() => saveProjectToServer(true)}
            disabled={isSaving}
            title="Save (Ctrl+S)"
          >
            <Save className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Save</span>
          </Button>

          <a
            href={`/api/projects/${projectId}/export/srt`}
            className="hidden sm:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border border-[#2C2D31] bg-[#202125] text-[11px] font-semibold hover:border-[#494A52]"
          >
            <Download className="h-3 w-3" />
            SRT
          </a>
        </div>
      </header>

      {recoveryCandidate ? (
        <div className="bg-[#212419] border-b border-[#4A552D] px-6 py-2 flex items-center justify-between gap-3 text-xs">
          <span className="text-[#E6F4B8]">
            Found unsaved local recovery edits from{" "}
            {new Date(recoveryCandidate.savedAt).toLocaleTimeString()}. Restore them?
          </span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="primary" onClick={applyRecoverySnapshot}>
              Restore Edits
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setRecoveryCandidate(null);
                void clearRecoverySnapshot(projectId);
              }}
            >
              Discard
            </Button>
          </div>
        </div>
      ) : null}

      {/* Main 3-Column Studio Workspace */}
      <main className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[310px_minmax(420px,1fr)_330px]">
        <LeftSidebar
          projectId={projectId}
          transcriptionJob={transcriptionJob}
          onStartTranscription={handleStartTranscription}
          onCancelJob={handleCancelJob}
          onRetryJob={handleRetryJob}
          focusCaptionIdRef={focusCaptionIdRef}
        />

        <section className="studio-center-glow flex flex-col items-center justify-start overflow-y-auto px-4 md:px-8 py-5 min-h-0">
          <VideoPreviewStage projectId={projectId} />
          <InteractiveTimeline
            onFocusCaptionText={(id) => focusCaptionIdRef.current?.(id)}
          />
        </section>

        <RightSidebar
          projectId={projectId}
          renderJob={renderJob}
          onStartRender={handleStartRender}
          onCancelJob={handleCancelJob}
          onRetryJob={handleRetryJob}
        />
      </main>
    </div>
  );
};

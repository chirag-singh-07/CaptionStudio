"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Clock,
  Copy,
  Film,
  FolderUp,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/primitives";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { formatTimecode } from "@/lib/utils";
import type { AspectRatio, ProjectSummary, TranscriptionLanguage } from "@/types/project";

const createFormSchema = z.object({
  name: z.string().trim().min(1, "Enter a project name").max(120),
  aspectRatio: z.enum(["9:16", "16:9", "1:1", "original"]),
  language: z.enum(["auto", "en", "hinglish", "gu"]),
});

type CreateFormValues = z.infer<typeof createFormSchema>;

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString();
}

export const ProjectDashboard: React.FC<{ initialProjects: ProjectSummary[] }> = ({
  initialProjects,
}) => {
  const router = useRouter();
  const { showToast } = useToast();
  const [projects, setProjects] = useState<ProjectSummary[]>(initialProjects);
  const [createOpen, setCreateOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ProjectSummary | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [health, setHealth] = useState<{
    ffmpeg: boolean;
    openaiConfigured: boolean;
    transcriptionProvider?: "nvidia" | "openai" | null;
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const form = useForm<CreateFormValues>({
    resolver: zodResolver(createFormSchema),
    defaultValues: {
      name: "",
      aspectRatio: "9:16",
      language: "auto",
    },
  });

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) {
          setHealth({
            ffmpeg: d.ffmpeg,
            openaiConfigured: d.transcriptionConfigured ?? d.openaiConfigured,
            transcriptionProvider: d.transcriptionProvider ?? null,
          });
        }
      })
      .catch(() => {});
  }, []);

  async function refreshProjects() {
    const res = await fetch("/api/projects", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setProjects(data.projects);
    }
  }

  async function onCreateSubmit(values: CreateFormValues) {
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not create project");
      setCreateOpen(false);
      form.reset();
      router.push(`/editor/${data.project.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to create project", "error");
    }
  }

  async function handleImportJson(file: File | undefined) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch("/api/projects/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Invalid project JSON");
      showToast(`Imported "${data.project.name}"`, "success");
      router.push(`/editor/${data.project.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not import project file", "error");
    } finally {
      if (importInputRef.current) importInputRef.current.value = "";
    }
  }

  async function handleRenameSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    try {
      setBusyId(renameTarget.id);
      const res = await fetch(`/api/projects/${renameTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: renameValue.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Rename failed");
      await refreshProjects();
      setRenameTarget(null);
      showToast("Project renamed", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Rename failed", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDuplicate(project: ProjectSummary) {
    try {
      setBusyId(project.id);
      const res = await fetch(`/api/projects/${project.id}/duplicate`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Duplicate failed");
      await refreshProjects();
      showToast(`Duplicated "${project.name}"`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Duplicate failed", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(project: ProjectSummary) {
    try {
      setBusyId(project.id);
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Delete failed");
      }
      setProjects((prev) => prev.filter((p) => p.id !== project.id));
      showToast(`Deleted "${project.name}"`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Delete failed", "error");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#101113] text-[#F4F4F5] flex flex-col">
      <header className="h-[68px] border-b border-[#2C2D31] bg-[#141518] px-6 md:px-10 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="w-8 h-8 rounded-[9px] bg-[#D3F36B] text-[#141610] grid place-items-center font-black text-base">
            ✳
          </span>
          <div>
            <div className="text-[15px] font-bold tracking-tight">Caption Studio</div>
            <div className="text-[11px] text-[#92939C]">Local AI Video Caption Workstation</div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {health ? (
            <div className="hidden sm:flex items-center gap-3 mr-2 text-[11px] text-[#92939C] border-r border-[#2C2D31] pr-4">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${health.ffmpeg ? "bg-[#D3F36B]" : "bg-red-400"}`}
                />
                FFmpeg {health.ffmpeg ? "ready" : "missing"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    health.openaiConfigured ? "bg-[#D3F36B]" : "bg-amber-400"
                  }`}
                />
                {health.transcriptionProvider === "nvidia"
                  ? "NVIDIA Whisper ready"
                  : health.openaiConfigured
                    ? "OpenAI ready"
                    : "API key needed"}
              </span>
            </div>
          ) : null}

          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => handleImportJson(e.target.files?.[0])}
          />
          <Button
            variant="default"
            onClick={() => importInputRef.current?.click()}
            data-testid="import-project-btn"
          >
            <FolderUp className="h-3.5 w-3.5" />
            Import Project
          </Button>
          <Button
            variant="primary"
            onClick={() => setCreateOpen(true)}
            data-testid="new-project-btn"
          >
            <Plus className="h-3.5 w-3.5" />
            New Project
          </Button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 md:px-10 py-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
          <div>
            <h1 className="text-xl font-bold tracking-tight">Recent Projects</h1>
            <p className="text-xs text-[#92939C] mt-1">
              Projects, captions, timelines, and media are saved locally on your workstation.
            </p>
          </div>
          <div className="text-xs text-[#92939C]">
            {projects.length} {projects.length === 1 ? "project" : "projects"}
          </div>
        </div>

        {projects.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#2C2D31] bg-[#151619] p-12 text-center">
            <div className="w-12 h-12 rounded-xl bg-[#202125] border border-[#2C2D31] text-[#D3F36B] grid place-items-center mx-auto mb-4">
              <Sparkles className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold mb-1.5">Create your first captioned video</h2>
            <p className="text-xs text-[#92939C] max-w-md mx-auto mb-5 leading-relaxed">
              Upload any MP4, MOV, or WebM clip, generate English, Hinglish, or Gujarati
              word-synced captions, style with 18 presets &amp; 20 animations, and export MP4.
            </p>
            <div className="flex items-center justify-center gap-3">
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Create New Project
              </Button>
              <Button variant="default" onClick={() => importInputRef.current?.click()}>
                <FolderUp className="h-3.5 w-3.5" />
                Import JSON Backup
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {projects.map((project) => (
              <div
                key={project.id}
                className="group rounded-xl border border-[#2C2D31] bg-[#18191C] overflow-hidden hover:border-[#494A52] transition-colors flex flex-col"
              >
                <Link
                  href={`/editor/${project.id}`}
                  className="relative aspect-video bg-[#101114] studio-stage-grid flex items-center justify-center overflow-hidden"
                >
                  {project.video?.thumbnailPath ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/projects/${project.id}/thumbnail?v=${encodeURIComponent(project.updatedAt)}`}
                      alt={project.name}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-[#6E7078]">
                      <Film className="h-7 w-7" />
                      <span className="text-[11px]">No video uploaded</span>
                    </div>
                  )}

                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    <span className="rounded-md bg-[#101113]/85 border border-[#2C2D31] px-2 py-0.5 text-[10px] font-semibold text-[#F4F4F5]">
                      {project.aspectRatio}
                    </span>
                    <span className="rounded-md bg-[#101113]/85 border border-[#2C2D31] px-2 py-0.5 text-[10px] font-medium text-[#A68AFF] uppercase">
                      {project.language}
                    </span>
                  </div>

                  {project.video?.duration ? (
                    <span className="absolute bottom-2.5 right-2.5 rounded-md bg-[#101113]/85 px-2 py-0.5 text-[10px] font-mono text-[#F4F4F5]">
                      {formatTimecode(project.video.duration)}
                    </span>
                  ) : null}
                </Link>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <Link
                      href={`/editor/${project.id}`}
                      className="text-sm font-bold text-[#F4F4F5] hover:text-[#D3F36B] transition-colors line-clamp-1"
                    >
                      {project.name}
                    </Link>
                    <div className="mt-1.5 flex items-center gap-3 text-[11px] text-[#92939C]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatRelativeDate(project.updatedAt)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Video className="h-3 w-3" />
                        {project.captionCount} captions
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#2C2D31]">
                    <Link href={`/editor/${project.id}`}>
                      <Button variant="primary" size="sm">
                        Open Editor
                      </Button>
                    </Link>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={busyId === project.id}
                        title="Rename project"
                        aria-label={`Rename ${project.name}`}
                        onClick={() => {
                          setRenameTarget(project);
                          setRenameValue(project.name);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={busyId === project.id}
                        title="Duplicate project"
                        aria-label={`Duplicate ${project.name}`}
                        onClick={() => handleDuplicate(project)}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={busyId === project.id}
                        title="Delete project"
                        aria-label={`Delete ${project.name}`}
                        className="hover:text-red-400"
                        onClick={() => handleDelete(project)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Project</DialogTitle>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(onCreateSubmit)} className="space-y-4">
            <div>
              <Label htmlFor="project-name-input">Project name</Label>
              <Input
                id="project-name-input"
                placeholder="e.g. Product Launch Reel"
                {...form.register("name")}
                autoFocus
              />
              {form.formState.errors.name ? (
                <p className="text-[11px] text-red-400 mt-1">
                  {form.formState.errors.name.message}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Target Aspect Ratio</Label>
                <Controller
                  control={form.control}
                  name="aspectRatio"
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onValueChange={(v) => field.onChange(v as AspectRatio)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="9:16">9:16 Portrait (Reels/Shorts)</SelectItem>
                        <SelectItem value="16:9">16:9 Landscape (YouTube)</SelectItem>
                        <SelectItem value="1:1">1:1 Square</SelectItem>
                        <SelectItem value="original">Original Video Ratio</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              <div>
                <Label>Speech Language</Label>
                <Controller
                  control={form.control}
                  name="language"
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onValueChange={(v) => field.onChange(v as TranscriptionLanguage)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="auto">Auto Detect</SelectItem>
                        <SelectItem value="en">English</SelectItem>
                        <SelectItem value="hinglish">Hinglish (Roman Hindi + Eng)</SelectItem>
                        <SelectItem value="gu">Gujarati (ગુજરાતી)</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="default" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? "Creating..." : "Create & Open Editor"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(renameTarget)} onOpenChange={(o) => !o && setRenameTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename Project</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleRenameSubmit} className="space-y-4">
            <div>
              <Label htmlFor="rename-input">Project name</Label>
              <Input
                id="rename-input"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="default" onClick={() => setRenameTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Save Name
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

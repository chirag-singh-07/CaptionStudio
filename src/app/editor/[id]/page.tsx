import React from "react";
import { notFound } from "next/navigation";
import { EditorWorkspace } from "@/components/editor/EditorWorkspace";
import { ToastProvider } from "@/components/ui/toast";
import { listProjectJobs } from "@/features/jobs/repository";
import { getProjectById } from "@/features/projects/repository";

export const dynamic = "force-dynamic";

export default async function EditorPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const project = await getProjectById(id);
  if (!project) {
    notFound();
  }
  const jobs = await listProjectJobs(id);

  return (
    <ToastProvider>
      <EditorWorkspace initialProject={project} initialJobs={jobs} />
    </ToastProvider>
  );
}

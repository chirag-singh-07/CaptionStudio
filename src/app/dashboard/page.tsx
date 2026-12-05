import React from "react";
import { listProjects } from "@/features/projects/repository";
import { ProjectDashboard } from "@/components/dashboard/ProjectDashboard";
import { ToastProvider } from "@/components/ui/toast";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const initialProjects = await listProjects();
  return (
    <ToastProvider>
      <ProjectDashboard initialProjects={initialProjects} />
    </ToastProvider>
  );
}

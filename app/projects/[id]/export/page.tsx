"use client";

import { AuthGate } from "@/components/AuthGate";
import { ProjectWorkspace } from "@/components/ProjectWorkspace";

export default function ProjectExportPage({ params }: { params: { id: string } }) {
  return (
    <AuthGate>
      {() => <ProjectWorkspace projectId={params.id} view="export" />}
    </AuthGate>
  );
}

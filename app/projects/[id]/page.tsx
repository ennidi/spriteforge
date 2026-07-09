"use client";

import { AuthGate } from "@/components/AuthGate";
import { ProjectWorkspace } from "@/components/ProjectWorkspace";

export default function ProjectPage({ params }: { params: { id: string } }) {
  return (
    <AuthGate>
      {() => <ProjectWorkspace projectId={params.id} view="overview" />}
    </AuthGate>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { ProjectCard } from "@/components/ProjectCard";
import { StatusNote } from "@/components/StatusNote";
import { requireSupabase } from "@/lib/supabase";
import { withSupabaseRetry } from "@/lib/supabaseRetry";
import type { Project } from "@/types";

export default function DashboardPage() {
  return (
    <AuthGate>
      {(user) => <DashboardContent userId={user.id} />}
    </AuthGate>
  );
}

function DashboardContent({ userId }: { userId: string }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const client = requireSupabase();

    async function loadProjects() {
      setLoading(true);
      setError("");
      try {
        const { data, error: projectError } = await withSupabaseRetry(
          () => client
            .from("projects")
            .select("*")
            .eq("user_id", userId)
            .order("updated_at", { ascending: false }),
          { onRetry: () => setError("Supabase is busy. Retrying project list...") }
        );
        if (projectError) throw projectError;
        if (cancelled) return;
        setProjects((data ?? []) as Project[]);
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not load projects.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadProjects();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="label">Workspace</p>
          <h1 className="mt-1 text-3xl font-black">Projects</h1>
        </div>
        <Link className="btn btn-primary" href="/projects/new">
          <Plus className="h-4 w-4" />
          New project
        </Link>
      </div>

      {loading ? (
        <StatusNote>Loading projects...</StatusNote>
      ) : error ? (
        <StatusNote>{error}</StatusNote>
      ) : projects.length === 0 ? (
        <StatusNote>No projects yet. Create your first character workspace to start forging frames.</StatusNote>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => <ProjectCard key={project.id} project={project} />)}
        </div>
      )}
    </section>
  );
}

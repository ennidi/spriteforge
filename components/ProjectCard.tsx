import Link from "next/link";
import { Clock, Grid2X2 } from "lucide-react";
import type { Project } from "@/types";

export function ProjectCard({ project }: { project: Project }) {
  return (
    <Link href={`/projects/${project.id}`} className="panel block p-5 transition hover:-translate-y-0.5 hover:border-forge-cyan">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-forge-ink">{project.name}</h2>
          <p className="mt-2 line-clamp-2 text-sm text-forge-muted">{project.description || "No description yet."}</p>
        </div>
        <Grid2X2 className="h-5 w-5 shrink-0 text-forge-cyan" />
      </div>
      <div className="mt-5 flex flex-wrap gap-2 text-xs text-forge-muted">
        <span className="rounded bg-[#0b1018] px-2 py-1">{project.canvas_size}x{project.canvas_size}</span>
        <span className="rounded bg-[#0b1018] px-2 py-1">{project.style || "Unstyled"}</span>
      </div>
      <div className="mt-4 flex items-center gap-2 text-xs text-forge-muted">
        <Clock className="h-3.5 w-3.5" />
        {new Date(project.updated_at).toLocaleDateString()}
      </div>
    </Link>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Save } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { requireSupabase } from "@/lib/supabase";
import { withSupabaseRetry } from "@/lib/supabaseRetry";
import type { CanvasSize } from "@/types";

const sizes: CanvasSize[] = [64, 128, 256, 512];

export default function NewProjectPage() {
  return (
    <AuthGate>
      {(user) => <NewProjectForm userId={user.id} />}
    </AuthGate>
  );
}

function NewProjectForm({ userId }: { userId: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [canvasSize, setCanvasSize] = useState<CanvasSize>(128);
  const [style, setStyle] = useState("pixel fantasy");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function createProject() {
    setBusy(true);
    setError("");

    try {
      const client = requireSupabase();
      const { data, error: insertError } = await withSupabaseRetry(
        () => client
          .from("projects")
          .insert({
            user_id: userId,
            name,
            description,
            canvas_size: canvasSize,
            style
          })
          .select("*")
          .single(),
        { onRetry: () => setError("Supabase is busy. Retrying project creation...") }
      );

      if (insertError) throw insertError;
      router.push(`/projects/${data.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create project.");
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-2xl panel p-6">
      <div className="mb-6">
        <p className="label">New project</p>
        <h1 className="mt-1 text-3xl font-black">Create character workspace</h1>
      </div>
      <div className="space-y-4">
        <label className="block space-y-2">
          <span className="label">Project name</span>
          <input className="field" value={name} onChange={(event) => setName(event.target.value)} placeholder="Knight controller sprites" />
        </label>
        <label className="block space-y-2">
          <span className="label">Description</span>
          <textarea className="field min-h-24" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Playable hero for a side-scroller." />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-2">
            <span className="label">Canvas size</span>
            <select className="field" value={canvasSize} onChange={(event) => setCanvasSize(Number(event.target.value) as CanvasSize)}>
              {sizes.map((size) => <option value={size} key={size}>{size}x{size}</option>)}
            </select>
          </label>
          <label className="block space-y-2">
            <span className="label">Visual style label</span>
            <input className="field" value={style} onChange={(event) => setStyle(event.target.value)} />
          </label>
        </div>
        {error && <p className="text-sm text-red-300">{error}</p>}
        <button className="btn btn-primary" onClick={createProject} disabled={!name || busy}>
          <Save className="h-4 w-4" />
          {busy ? "Creating..." : "Create project"}
        </button>
      </div>
    </section>
  );
}

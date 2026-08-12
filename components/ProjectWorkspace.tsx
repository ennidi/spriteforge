"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Archive, Download, Layers, Play, Trash2, Undo2, UserRound } from "lucide-react";
import { AnimationEditor, type AnimationWithFrames } from "@/components/AnimationEditor";
import { AssetLibrary } from "@/components/AssetLibrary";
import { CharacterLibrary } from "@/components/CharacterLibrary";
import { ExportPanel } from "@/components/ExportPanel";
import { AnimationPlaybackCanvas, SpritePreview } from "@/components/SpritePreview";
import { StatusNote } from "@/components/StatusNote";
import { requireSupabase } from "@/lib/supabase";
import { withSupabaseRetry } from "@/lib/supabaseRetry";
import type { Animation, AnimationFrame, Character, Project } from "@/types";

type WorkspaceSnapshot = {
  label: string;
  project: Project;
  characters: Character[];
  animations: Animation[];
  frames: AnimationFrame[];
};

function HudSprites({ animations, canvasSize, characters }: { animations: AnimationWithFrames[]; canvasSize: Project["canvas_size"]; characters: Character[] }) {
  const playfulAnimations = useMemo(() => {
    const desiredCharacters = ["ennidi", "bean"];
    const desiredAnimations = ["light_attack", "heavy_attack"];
    const desiredDirections = ["right", "left"];
    const picked = new Map<string, AnimationWithFrames>();

    for (const characterName of desiredCharacters) {
      const character = characters.find((item) => item.name.toLowerCase() === characterName);
      if (!character) continue;

      for (const animationName of desiredAnimations) {
        for (const direction of desiredDirections) {
          const animation = animations.find((item) => (
            item.character_id === character.id &&
            item.name === animationName &&
            item.direction === direction &&
            item.frames.length > 0
          ));
          if (animation) picked.set(animation.id, animation);
        }
      }
    }

    return [...picked.values()];
  }, [animations, characters]);

  const spots = [
    "left-[7.2rem] top-1 h-10 w-10 -rotate-6",
    "left-[10.4rem] top-3 h-8 w-8 rotate-6",
    "left-[13.2rem] -top-1 h-12 w-12 rotate-2",
    "left-[17rem] top-2 h-9 w-9 -rotate-3",
    "right-[28rem] top-1 h-10 w-10 rotate-6",
    "right-[24.5rem] top-3 h-8 w-8 -rotate-6",
    "right-[21.2rem] -top-1 h-12 w-12 rotate-3",
    "right-[17.5rem] top-2 h-9 w-9 -rotate-2"
  ];

  if (playfulAnimations.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-30 hidden h-16 overflow-hidden md:block" aria-hidden="true">
      {playfulAnimations.map((animation, index) => (
        <div
          key={`${animation.id}-${index}`}
          className={`absolute ${spots[index % spots.length]} opacity-95 drop-shadow-[0_0_14px_rgba(45,247,212,0.35)]`}
        >
          <AnimationPlaybackCanvas
            animation={animation}
            canvasSize={canvasSize}
            playing
            checkerboard={false}
            solid="transparent"
            frameless
            className="bg-transparent"
          />
        </div>
      ))}
    </div>
  );
}

function WallpaperSprites({ animations, canvasSize }: { animations: AnimationWithFrames[]; canvasSize: Project["canvas_size"] }) {
  const wallpaperAnimations = useMemo(() => {
    const playable = animations.filter((animation) => animation.frames.length > 0);
    return [...playable]
      .sort(() => Math.random() - 0.5)
      .slice(0, 12);
  }, [animations]);

  const spots = [
    "left-[3%] top-[18%] h-40 w-40 -rotate-6",
    "left-[72%] top-[12%] h-48 w-48 rotate-6",
    "left-[12%] top-[56%] h-44 w-44 rotate-3",
    "left-[84%] top-[48%] h-52 w-52 -rotate-6",
    "left-[48%] top-[72%] h-40 w-40 rotate-6",
    "left-[34%] top-[20%] h-36 w-36 -rotate-3",
    "left-[62%] top-[60%] h-44 w-44 rotate-2",
    "left-[2%] top-[78%] h-48 w-48 rotate-6",
    "left-[88%] top-[78%] h-40 w-40 -rotate-3",
    "left-[44%] top-[8%] h-36 w-36 rotate-3",
    "left-[22%] top-[36%] h-52 w-52 -rotate-2",
    "left-[68%] top-[34%] h-36 w-36 rotate-6"
  ];

  if (wallpaperAnimations.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-0 hidden overflow-hidden opacity-20 blur-[0.2px] md:block" aria-hidden="true">
      {wallpaperAnimations.map((animation, index) => (
        <div
          key={`${animation.id}-wallpaper-${index}`}
          className={`absolute ${spots[index % spots.length]} drop-shadow-[0_0_26px_rgba(45,247,212,0.24)]`}
        >
          <AnimationPlaybackCanvas
            animation={animation}
            canvasSize={canvasSize}
            playing
            checkerboard={false}
            solid="transparent"
            frameless
            className="bg-transparent"
          />
        </div>
      ))}
    </div>
  );
}

export function ProjectWorkspace({ projectId, view }: { projectId: string; view: "overview" | "characters" | "assets" | "animations" | "pixel-snap" | "preview" | "export" }) {
  const [project, setProject] = useState<Project | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [animations, setAnimations] = useState<AnimationWithFrames[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingAssets, setDeletingAssets] = useState(false);
  const [deleteAllPassword, setDeleteAllPassword] = useState("");
  const [undoing, setUndoing] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [activeCharacterId, setActiveCharacterId] = useState("");
  const [error, setError] = useState("");
  const hasLoadedRef = useRef(false);
  const loadingProjectRef = useRef<Promise<void> | null>(null);
  const projectRef = useRef<Project | null>(null);
  const charactersRef = useRef<Character[]>([]);
  const animationsRef = useRef<AnimationWithFrames[]>([]);

  function flattenFrames(animationRows: AnimationWithFrames[]) {
    return animationRows.flatMap((animation) => animation.frames);
  }

  function snapshotSignature(charactersToSign: Character[], animationsToSign: AnimationWithFrames[], framesToSign: AnimationFrame[]) {
    return JSON.stringify({
      characters: charactersToSign.map((item) => [item.id, item.name, item.original_image_url, item.normalized_image_url]),
      animations: animationsToSign.map((item) => [item.id, item.character_id, item.name, item.direction, item.fps, item.loop, item.loop_start, item.loop_end]),
      frames: framesToSign.map((item) => [item.id, item.animation_id, item.frame_index, item.image_url, item.pivot_x, item.pivot_y])
    });
  }

  const makeSnapshot = useCallback((label: string): WorkspaceSnapshot | null => {
    const currentProject = projectRef.current;
    if (!currentProject) return null;

    return {
      label,
      project: currentProject,
      characters: charactersRef.current.map((item) => ({ ...item })),
      animations: animationsRef.current.map(({ frames: _frames, ...animation }) => ({ ...animation })),
      frames: flattenFrames(animationsRef.current).map((frame) => ({ ...frame }))
    };
  }, []);

  const prepareUndoSnapshot = useCallback((label: string) => {
    const snapshot = makeSnapshot(label);
    if (snapshot) setUndoSnapshot(snapshot);
  }, [makeSnapshot]);

  const runProjectLoad = useCallback(async () => {
    if (!hasLoadedRef.current) {
      setLoading(true);
    }
    setError("");

    try {
      const client = requireSupabase();

      const { data: projectData, error: projectError } = await withSupabaseRetry(
        () => client.from("projects").select("*").eq("id", projectId).single()
      );

      if (projectError) throw projectError;

      const { data: characterData, error: characterError } = await withSupabaseRetry(
        () => client.from("characters").select("*").eq("project_id", projectId).order("created_at", { ascending: true })
      );
      if (characterError) throw characterError;

      const { data: animationData, error: animationError } = await withSupabaseRetry(
        () => client.from("animations").select("*").eq("project_id", projectId).order("created_at", { ascending: true })
      );
      if (animationError) throw animationError;

      const animationRows = (animationData ?? []) as Animation[];
      let frameRows: AnimationFrame[] = [];
      if (animationRows.length > 0) {
        const animationIds = animationRows.map((animation) => animation.id);
        const pageSize = 1000;
        for (let from = 0; ; from += pageSize) {
          const { data, error: frameError } = await withSupabaseRetry(
            () => client
              .from("frames")
              .select("*")
              .in("animation_id", animationIds)
              .order("animation_id", { ascending: true })
              .order("frame_index", { ascending: true })
              .range(from, from + pageSize - 1)
          );
          if (frameError) throw frameError;

          const page = (data ?? []) as AnimationFrame[];
          frameRows = [...frameRows, ...page];
          if (page.length < pageSize) break;
        }
      }

      const nextProject = projectData as Project;
      const { data: projectRows, error: projectsError } = await withSupabaseRetry(
        () => client
          .from("projects")
          .select("*")
          .eq("user_id", nextProject.user_id)
          .order("updated_at", { ascending: false })
      );
      if (projectsError) throw projectsError;

      const nextCharacters = (characterData ?? []) as Character[];
      const nextAnimations = animationRows.map((animation) => ({
          ...animation,
          frames: frameRows.filter((frame) => frame.animation_id === animation.id).sort((a, b) => a.frame_index - b.frame_index)
        }));

      const previousFrames = flattenFrames(animationsRef.current);
      const previousSignature = snapshotSignature(charactersRef.current, animationsRef.current, previousFrames);
      const nextSignature = snapshotSignature(nextCharacters, nextAnimations, frameRows);
      if (hasLoadedRef.current && projectRef.current && previousSignature !== nextSignature) {
        const snapshot = makeSnapshot("Undo last workspace change");
        if (snapshot) setUndoSnapshot(snapshot);
      }

      projectRef.current = nextProject;
      charactersRef.current = nextCharacters;
      animationsRef.current = nextAnimations;
      setProject(nextProject);
      setProjects((projectRows ?? []) as Project[]);
      setCharacters(nextCharacters);
      setAnimations(nextAnimations);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load project.");
    } finally {
      hasLoadedRef.current = true;
      setLoading(false);
    }
  }, [makeSnapshot, projectId]);

  const loadProject = useCallback(async () => {
    if (loadingProjectRef.current) {
      await loadingProjectRef.current;
      return;
    }

    const load = runProjectLoad().finally(() => {
      loadingProjectRef.current = null;
    });
    loadingProjectRef.current = load;
    await load;
  }, [runProjectLoad]);

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

  const exportableFrames = useMemo(() => animations.reduce((sum, animation) => sum + animation.frames.length, 0), [animations]);
  const unassignedAnimationCount = useMemo(() => animations.filter((animation) => !animation.character_id).length, [animations]);

  useEffect(() => {
    if (activeCharacterId === "all" && view === "preview") return;
    if (activeCharacterId === "unassigned" && unassignedAnimationCount > 0) return;
    if (characters.some((item) => item.id === activeCharacterId)) return;
    setActiveCharacterId(view === "preview" ? "all" : characters[0]?.id ?? (unassignedAnimationCount > 0 ? "unassigned" : ""));
  }, [activeCharacterId, characters, unassignedAnimationCount, view]);

  function CharacterTabs() {
    if (characters.length === 0 && unassignedAnimationCount === 0) return null;

    return (
      <section className="panel p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="label px-2">Character</span>
          {view === "preview" && (
            <button
              className={activeCharacterId === "all" ? "btn border-forge-cyan text-forge-cyan" : "btn"}
              onClick={() => setActiveCharacterId("all")}
            >
              All
              <span className="rounded bg-[#0b0816] px-1.5 py-0.5 text-xs text-forge-muted">{animations.length}</span>
            </button>
          )}
          {characters.map((item) => {
            const count = animations.filter((animation) => animation.character_id === item.id).length;
            return (
              <button
                key={item.id}
                className={activeCharacterId === item.id ? "btn border-forge-cyan text-forge-cyan" : "btn"}
                onClick={() => setActiveCharacterId(item.id)}
              >
                {item.name}
                <span className="rounded bg-[#0b0816] px-1.5 py-0.5 text-xs text-forge-muted">{count}</span>
              </button>
            );
          })}
          {unassignedAnimationCount > 0 && (
            <button
              className={activeCharacterId === "unassigned" ? "btn border-forge-cyan text-forge-cyan" : "btn"}
              onClick={() => setActiveCharacterId("unassigned")}
            >
              Unassigned
              <span className="rounded bg-[#0b0816] px-1.5 py-0.5 text-xs text-forge-muted">{unassignedAnimationCount}</span>
            </button>
          )}
        </div>
      </section>
    );
  }

  async function restoreUndoSnapshot() {
    if (!project || !undoSnapshot) return;
    setUndoing(true);
    setError("");

    try {
      const client = requireSupabase();
      const currentAnimationIds = animationsRef.current.map((animation) => animation.id);
      if (currentAnimationIds.length > 0) {
        const { error: frameDeleteError } = await client.from("frames").delete().in("animation_id", currentAnimationIds);
        if (frameDeleteError) throw frameDeleteError;
      }

      const { error: animationDeleteError } = await client.from("animations").delete().eq("project_id", project.id);
      if (animationDeleteError) throw animationDeleteError;

      const { error: characterDeleteError } = await client.from("characters").delete().eq("project_id", project.id);
      if (characterDeleteError) throw characterDeleteError;

      if (undoSnapshot.characters.length > 0) {
        const { error: characterInsertError } = await client.from("characters").insert(undoSnapshot.characters);
        if (characterInsertError) throw characterInsertError;
      }

      if (undoSnapshot.animations.length > 0) {
        const { error: animationInsertError } = await client.from("animations").insert(undoSnapshot.animations);
        if (animationInsertError) throw animationInsertError;
      }

      for (let index = 0; index < undoSnapshot.frames.length; index += 100) {
        const chunk = undoSnapshot.frames.slice(index, index + 100);
        if (chunk.length > 0) {
          const { error: frameInsertError } = await client.from("frames").insert(chunk);
          if (frameInsertError) throw frameInsertError;
        }
      }

      setUndoSnapshot(null);
      await loadProject();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not undo the last change.");
    } finally {
      setUndoing(false);
    }
  }

  async function deleteAllCharacterAssets() {
    if (!project) return;
    if (deleteAllPassword !== "yes") {
      setError("Type yes before deleting all character assets.");
      return;
    }

    prepareUndoSnapshot("Undo deleted character assets");
    setDeletingAssets(true);
    setError("");

    try {
      const client = requireSupabase();
      const animationIds = animations.map((animation) => animation.id);

      if (animationIds.length > 0) {
        const { error: frameError } = await client.from("frames").delete().in("animation_id", animationIds);
        if (frameError) throw frameError;
      }

      const { error: animationError } = await client.from("animations").delete().eq("project_id", project.id);
      if (animationError) throw animationError;

      const { error: characterError } = await client.from("characters").delete().eq("project_id", project.id);
      if (characterError) throw characterError;

      await loadProject();
      setDeleteAllPassword("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete character assets.");
    } finally {
      setDeletingAssets(false);
    }
  }

  if (loading) return <StatusNote>Loading project...</StatusNote>;
  if (error) return <StatusNote>{error}</StatusNote>;
  if (!project) return <StatusNote>Project not found.</StatusNote>;

  const tabs = [
    ["overview", "Overview", Layers, `/projects/${project.id}`],
    ["characters", "Characters", UserRound, `/projects/${project.id}/characters`],
    ["assets", "Assets", Archive, `/projects/${project.id}/assets`],
    ["preview", "Preview", Play, `/projects/${project.id}/preview`],
    ["export", "Export", Download, `/projects/${project.id}/export`]
  ] as const;

  return (
    <div className="relative">
      <WallpaperSprites animations={animations} canvasSize={project.canvas_size} />
      <HudSprites animations={animations} canvasSize={project.canvas_size} characters={characters} />
      <div className="relative z-10 space-y-6">
      <section className="panel p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="label">{project.canvas_size}x{project.canvas_size} canvas</p>
            <h1 className="glow-text mt-1 text-3xl font-black">{project.name}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-forge-muted">{project.description || "Build animation-ready frame sets for this character project."}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={() => void restoreUndoSnapshot()} disabled={undoing || !undoSnapshot} title={undoSnapshot?.label ?? "No undo available"}>
              <Undo2 className="h-4 w-4" />
              {undoing ? "Undoing..." : "Undo"}
            </button>
            <input
              className="field w-24"
              type="password"
              value={deleteAllPassword}
              onChange={(event) => setDeleteAllPassword(event.target.value)}
              placeholder="yes"
              aria-label="Delete all password"
            />
            <button className="btn border-red-400/60 text-red-200 hover:border-red-300" onClick={() => void deleteAllCharacterAssets()} disabled={deletingAssets || deleteAllPassword !== "yes" || (characters.length === 0 && animations.length === 0)}>
              <Trash2 className="h-4 w-4" />
              {deletingAssets ? "Deleting..." : "Delete character assets"}
            </button>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          {tabs.map(([key, label, Icon, href]) => (
            <Link key={key} className={key === view ? "btn border-forge-cyan text-forge-cyan" : "btn"} href={href}>
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          ))}
        </div>
      </section>

      {view === "overview" && (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          <div className="panel p-5">
            <p className="label">Characters</p>
            <p className="mt-3 text-3xl font-black text-forge-ink">{characters.length}</p>
            <p className="mt-2 text-sm text-forge-muted">Separate character assets</p>
          </div>
          <div className="panel p-5">
            <p className="label">Animations</p>
            <p className="mt-3 text-3xl font-black text-forge-ink">{animations.length}</p>
            <p className="mt-2 text-sm text-forge-muted">Character-bound animation sets</p>
          </div>
          <div className="panel p-5">
            <p className="label">Frames</p>
            <p className="mt-3 text-3xl font-black text-forge-ink">{exportableFrames}</p>
            <p className="mt-2 text-sm text-forge-muted">Normalized PNG frames</p>
          </div>
          <div className="panel p-5">
            <p className="label">Style</p>
            <p className="mt-3 text-xl font-black text-forge-ink">{project.style || "None"}</p>
            <p className="mt-2 text-sm text-forge-muted">Project style label</p>
          </div>
        </div>
      )}

      {view === "characters" && (
        <CharacterLibrary projectId={project.id} project={project} projects={projects} canvasSize={project.canvas_size} characters={characters} animations={animations} onChanged={loadProject} onBeforeChange={prepareUndoSnapshot} />
      )}

      {view === "assets" && (
        <AssetLibrary project={project} characters={characters} animations={animations} onChanged={loadProject} onBeforeChange={prepareUndoSnapshot} />
      )}

      {view === "animations" && (
        <>
          <CharacterTabs />
          <AnimationEditor
            projectId={project.id}
            canvasSize={project.canvas_size}
            character={characters[0] ?? null}
            characters={characters}
            animations={animations}
            projectStyle={project.style}
            onChanged={loadProject}
            onBeforeChange={prepareUndoSnapshot}
            selectedCharacterId={activeCharacterId}
            onSelectedCharacterIdChange={setActiveCharacterId}
          />
        </>
      )}
      {view === "preview" && (
        <>
          <CharacterTabs />
          <SpritePreview
            animations={animations}
            canvasSize={project.canvas_size}
            characters={characters}
            selectedCharacterId={activeCharacterId}
          />
        </>
      )}
      {view === "export" && <ExportPanel project={project} characters={characters} animations={animations} canvasSize={project.canvas_size} />}
      </div>
    </div>
  );
}

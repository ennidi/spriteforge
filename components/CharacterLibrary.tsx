"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Download, Grid2X2, Trash2, UserRound } from "lucide-react";
import { AssetGenerator } from "@/components/AssetGenerator";
import { AnimationEditor, type AnimationWithFrames } from "@/components/AnimationEditor";
import { PixelSnapStudio } from "@/components/PixelSnapStudio";
import { AnimationPlaybackCanvas } from "@/components/SpritePreview";
import { SpritesheetImporter } from "@/components/SpritesheetImporter";
import { UploadCharacter } from "@/components/UploadCharacter";
import { buildCharacterManifest, downloadJson, type ExportPreset } from "@/lib/manifests";
import { requireSupabase } from "@/lib/supabase";
import type { CanvasSize, Character, Project } from "@/types";

export function CharacterLibrary({
  projectId,
  project,
  projects,
  canvasSize,
  characters,
  animations,
  onChanged,
  onBeforeChange
}: {
  projectId: string;
  project: Project;
  projects: Project[];
  canvasSize: CanvasSize;
  characters: Character[];
  animations: AnimationWithFrames[];
  onChanged: () => void | Promise<void>;
  onBeforeChange?: (label: string) => void;
}) {
  const [previewCharacterId, setPreviewCharacterId] = useState("");
  const [previewPreset, setPreviewPreset] = useState<ExportPreset>("generic");
  const [pendingDeleteCharacterId, setPendingDeleteCharacterId] = useState("");
  const [deletingCharacterId, setDeletingCharacterId] = useState("");
  const [movingCharacterId, setMovingCharacterId] = useState("");
  const [selectedCharacterId, setSelectedCharacterId] = useState("");
  const [characterOptionsOpen, setCharacterOptionsOpen] = useState(false);
  const [characterImportOpen, setCharacterImportOpen] = useState(false);
  const [pixelSnapOpen, setPixelSnapOpen] = useState(false);
  const [selectedAnimationByCharacterId, setSelectedAnimationByCharacterId] = useState<Record<string, string>>({});
  const [moveTargetByCharacterId, setMoveTargetByCharacterId] = useState<Record<string, string>>({});
  const [newProjectNameByCharacterId, setNewProjectNameByCharacterId] = useState<Record<string, string>>({});
  const [deleteStatus, setDeleteStatus] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [moveStatus, setMoveStatus] = useState("");
  const [moveError, setMoveError] = useState("");
  const targetProjects = useMemo(() => projects.filter((item) => item.id !== projectId), [projectId, projects]);
  const previewCharacter = characters.find((character) => character.id === previewCharacterId);
  const selectedCharacter = characters.find((character) => character.id === selectedCharacterId) ?? null;
  const selectedCharacterAnimations = useMemo(
    () => selectedCharacter ? animations.filter((animation) => animation.character_id === selectedCharacter.id) : [],
    [animations, selectedCharacter]
  );
  const selectedAnimationId = selectedCharacter
    ? selectedAnimationByCharacterId[selectedCharacter.id] ?? selectedCharacterAnimations[0]?.id ?? "all"
    : "all";
  const previewManifest = useMemo(() => {
    if (!previewCharacter) return null;
    return buildCharacterManifest({ project, character: previewCharacter, animations, preset: previewPreset });
  }, [animations, previewCharacter, previewPreset, project]);
  const cardPreviewAnimations = useMemo(() => {
    const previews = new Map<string, AnimationWithFrames>();
    for (const character of characters) {
      const characterAnimations = animations.filter((animation) => animation.character_id === character.id && animation.frames.length > 0);
      if (characterAnimations.length === 0) continue;
      const randomIndex = Math.floor(Math.random() * characterAnimations.length);
      previews.set(character.id, characterAnimations[randomIndex]);
    }
    return previews;
  }, [animations, characters]);

  useEffect(() => {
    if (characters.some((character) => character.id === selectedCharacterId)) return;
    setSelectedCharacterId("");
  }, [characters, selectedCharacterId]);

  useEffect(() => {
    if (!selectedCharacter) return;
    const current = selectedAnimationByCharacterId[selectedCharacter.id] ?? selectedCharacterAnimations[0]?.id ?? "all";
    if (current === "all" || selectedCharacterAnimations.some((animation) => animation.id === current)) return;
    setSelectedAnimationByCharacterId((state) => ({ ...state, [selectedCharacter.id]: "all" }));
  }, [selectedAnimationByCharacterId, selectedCharacter, selectedCharacterAnimations]);

  function downloadManifest(character: Character, preset: ExportPreset) {
    const manifest = buildCharacterManifest({ project, character, animations, preset });
    const suffix = preset === "generic" ? "character-manifest" : `${preset}-manifest`;
    downloadJson(manifest, `${character.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "character"}-${suffix}.json`);
  }

  async function deleteCharacter(character: Character) {
    setDeleteError("");

    if (pendingDeleteCharacterId !== character.id) {
      const animationCount = animations.filter((animation) => animation.character_id === character.id).length;
      setPendingDeleteCharacterId(character.id);
      setDeleteStatus(`Press Confirm delete to remove ${character.name} and ${animationCount} animation set${animationCount === 1 ? "" : "s"}.`);
      return;
    }

    setDeletingCharacterId(character.id);
    setDeleteStatus(`Deleting ${character.name}...`);
    onBeforeChange?.(`Undo deleted ${character.name}`);

    try {
      const client = requireSupabase();
      const characterAnimations = animations.filter((animation) => animation.character_id === character.id);
      const animationIds = characterAnimations.map((animation) => animation.id);

      if (animationIds.length > 0) {
        const { error: frameError } = await client.from("frames").delete().in("animation_id", animationIds);
        if (frameError) throw frameError;
      }

      const { error: animationError } = await client.from("animations").delete().eq("character_id", character.id);
      if (animationError) throw animationError;

      const { error: characterError } = await client.from("characters").delete().eq("id", character.id);
      if (characterError) throw characterError;

      if (previewCharacterId === character.id) {
        setPreviewCharacterId("");
      }
      setPendingDeleteCharacterId("");
      setDeleteStatus(`${character.name} deleted. Use Undo if you need it back.`);
      await onChanged();
    } catch (caught) {
      setDeleteError(caught instanceof Error ? caught.message : "Could not delete character.");
      setDeleteStatus("");
    } finally {
      setDeletingCharacterId("");
    }
  }

  async function moveCharacter(character: Character) {
    const targetProjectId = moveTargetByCharacterId[character.id];
    const targetProject = targetProjects.find((item) => item.id === targetProjectId);
    if (!targetProject) {
      setMoveError("Choose a destination project first.");
      return;
    }

    setMovingCharacterId(character.id);
    setMoveStatus(`Moving ${character.name} to ${targetProject.name}...`);
    setMoveError("");

    try {
      const client = requireSupabase();
      const characterAnimations = animations.filter((animation) => animation.character_id === character.id);
      const animationIds = characterAnimations.map((animation) => animation.id);

      if (animationIds.length > 0) {
        const { error: animationError } = await client
          .from("animations")
          .update({ project_id: targetProject.id })
          .in("id", animationIds);
        if (animationError) throw animationError;
      }

      const { error: characterError } = await client
        .from("characters")
        .update({ project_id: targetProject.id })
        .eq("id", character.id);
      if (characterError) throw characterError;

      if (previewCharacterId === character.id) {
        setPreviewCharacterId("");
      }
      setMoveTargetByCharacterId((current) => ({ ...current, [character.id]: "" }));
      setMoveStatus(`${character.name} moved to ${targetProject.name}.`);
      await onChanged();
    } catch (caught) {
      setMoveError(caught instanceof Error ? caught.message : "Could not move character.");
      setMoveStatus("");
    } finally {
      setMovingCharacterId("");
    }
  }

  async function moveCharacterToNewProject(character: Character) {
    const projectName = newProjectNameByCharacterId[character.id]?.trim();
    if (!projectName) {
      setMoveError("Name the new project first.");
      return;
    }

    setMovingCharacterId(character.id);
    setMoveStatus(`Creating ${projectName} and moving ${character.name}...`);
    setMoveError("");

    try {
      const client = requireSupabase();
      const { data: newProject, error: projectError } = await client
        .from("projects")
        .insert({
          user_id: project.user_id,
          name: projectName,
          description: `Character project for ${character.name}`,
          canvas_size: project.canvas_size,
          style: project.style
        })
        .select("*")
        .single();
      if (projectError) throw projectError;

      const characterAnimations = animations.filter((animation) => animation.character_id === character.id);
      const animationIds = characterAnimations.map((animation) => animation.id);

      if (animationIds.length > 0) {
        const { error: animationError } = await client
          .from("animations")
          .update({ project_id: newProject.id })
          .in("id", animationIds);
        if (animationError) throw animationError;
      }

      const { error: characterError } = await client
        .from("characters")
        .update({ project_id: newProject.id })
        .eq("id", character.id);
      if (characterError) throw characterError;

      if (previewCharacterId === character.id) {
        setPreviewCharacterId("");
      }
      setNewProjectNameByCharacterId((current) => ({ ...current, [character.id]: "" }));
      setMoveStatus(`${character.name} moved to new project ${projectName}.`);
      await onChanged();
    } catch (caught) {
      setMoveError(caught instanceof Error ? caught.message : "Could not create project and move character.");
      setMoveStatus("");
    } finally {
      setMovingCharacterId("");
    }
  }

  return (
    <section className="space-y-5">
      <div className="panel p-5">
        <div className="flex items-center gap-2">
          <UserRound className="h-5 w-5 text-forge-cyan" />
          <div>
            <p className="label">Characters</p>
            <h2 className="mt-1 text-xl font-bold">Character gallery</h2>
          </div>
        </div>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-forge-muted">
          Choose a character to open its animation lab.
        </p>
        {deleteStatus && <p className="mt-3 text-sm text-forge-cyan">{deleteStatus}</p>}
        {deleteError && <p className="mt-3 text-sm text-red-300">{deleteError}</p>}
        {moveStatus && <p className="mt-3 text-sm text-forge-cyan">{moveStatus}</p>}
        {moveError && <p className="mt-3 text-sm text-red-300">{moveError}</p>}
      </div>

      {selectedCharacter ? (
        <section className="space-y-5">
          <div className="panel p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <button className="btn mb-4" onClick={() => setSelectedCharacterId("")}>
                  <ArrowLeft className="h-4 w-4" />
                  Return to characters
                </button>
                <p className="label">Character animation lab</p>
                <h2 className="glow-text mt-1 text-2xl font-black">{selectedCharacter.name}</h2>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-forge-muted">
                  Pick one animation folder, tune the frames, then run Pixel Snap near the frame tools when you need cleanup.
                </p>
              </div>
            </div>

            <div className="mt-4 grid gap-3 rounded-md border border-forge-line bg-[#0b0816] p-3 lg:grid-cols-[1fr_auto] lg:items-end">
              <label>
                <span className="label">Animation folder</span>
                <select
                  className="field mt-1"
                  value={selectedAnimationId}
                  onChange={(event) => setSelectedAnimationByCharacterId((state) => ({ ...state, [selectedCharacter.id]: event.target.value }))}
                >
                  <option value="all">All animation folders</option>
                  {selectedCharacterAnimations.map((animation) => (
                    <option key={animation.id} value={animation.id}>{animation.name}_{animation.direction} ({animation.frames.length})</option>
                  ))}
                </select>
              </label>
              <span className="rounded bg-[#120a24] px-3 py-2 text-sm text-forge-muted">
                {selectedCharacterAnimations.length} folders · {selectedCharacterAnimations.reduce((sum, animation) => sum + animation.frames.length, 0)} frames
              </span>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <details className="panel p-4 lg:col-span-2" open={characterOptionsOpen} onToggle={(event) => setCharacterOptionsOpen(event.currentTarget.open)}>
              <summary className="cursor-pointer list-none">
                <div className="flex items-center justify-between gap-3">
                  <p className="label">Character options</p>
                  <span className="btn pointer-events-none">{characterOptionsOpen ? "Close" : "Open"}</span>
                </div>
              </summary>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <button className="btn" onClick={() => downloadManifest(selectedCharacter, "generic")}>
                  <Download className="h-4 w-4" />
                  Manifest
                </button>
                <button className="btn" onClick={() => {
                  setPreviewCharacterId(selectedCharacter.id);
                  setPreviewPreset("generic");
                }}>
                  Preview JSON
                </button>
                <button className="btn" onClick={() => downloadManifest(selectedCharacter, "godot4")}>Godot 4</button>
                <button className="btn" onClick={() => downloadManifest(selectedCharacter, "unity")}>Unity</button>
              </div>
              <div className="mt-3 grid gap-2 rounded-md border border-forge-line bg-[#0b1018] p-3 md:grid-cols-2">
                {targetProjects.length > 0 && (
                  <>
                    <select
                      className="field"
                      value={moveTargetByCharacterId[selectedCharacter.id] ?? ""}
                      onChange={(event) => setMoveTargetByCharacterId((current) => ({ ...current, [selectedCharacter.id]: event.target.value }))}
                    >
                      <option value="">Move to project...</option>
                      {targetProjects.map((targetProject) => (
                        <option key={targetProject.id} value={targetProject.id}>{targetProject.name}</option>
                      ))}
                    </select>
                    <button
                      className="btn"
                      onClick={() => void moveCharacter(selectedCharacter)}
                      disabled={movingCharacterId === selectedCharacter.id || !moveTargetByCharacterId[selectedCharacter.id]}
                    >
                      <ArrowRight className="h-4 w-4" />
                      {movingCharacterId === selectedCharacter.id ? "Moving..." : "Move character"}
                    </button>
                  </>
                )}
                <input
                  className="field"
                  value={newProjectNameByCharacterId[selectedCharacter.id] ?? ""}
                  onChange={(event) => setNewProjectNameByCharacterId((current) => ({ ...current, [selectedCharacter.id]: event.target.value }))}
                  placeholder="New project name"
                />
                <button
                  className="btn"
                  onClick={() => void moveCharacterToNewProject(selectedCharacter)}
                  disabled={movingCharacterId === selectedCharacter.id || !newProjectNameByCharacterId[selectedCharacter.id]?.trim()}
                >
                  <ArrowRight className="h-4 w-4" />
                  {movingCharacterId === selectedCharacter.id ? "Moving..." : "Move to new project"}
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  className="btn border-red-400/60 text-red-200 hover:border-red-300"
                  onClick={() => void deleteCharacter(selectedCharacter)}
                  disabled={deletingCharacterId === selectedCharacter.id}
                >
                  <Trash2 className="h-4 w-4" />
                  {deletingCharacterId === selectedCharacter.id ? "Deleting..." : pendingDeleteCharacterId === selectedCharacter.id ? "Confirm delete" : "Delete character"}
                </button>
                {pendingDeleteCharacterId === selectedCharacter.id && (
                  <button className="btn" onClick={() => {
                    setPendingDeleteCharacterId("");
                    setDeleteStatus("");
                  }}>
                    Cancel delete
                  </button>
                )}
              </div>
            </details>
            <UploadCharacter projectId={projectId} canvasSize={canvasSize} existingCharacter={selectedCharacter} onUploaded={onChanged} />
          </div>

          <AnimationEditor
            projectId={projectId}
            canvasSize={canvasSize}
            character={selectedCharacter}
            characters={characters}
            animations={animations}
            projectStyle={project.style}
            onChanged={onChanged}
            onBeforeChange={onBeforeChange}
            selectedCharacterId={selectedCharacter.id}
            lockSelectedCharacter
            focusedAnimationId={selectedAnimationId}
            headingLabel={`${selectedCharacter.name} frame tools`}
            headingHint="Everything here is scoped to the selected character and animation folder."
          />

          <details className="panel p-5" open={pixelSnapOpen} onToggle={(event) => setPixelSnapOpen(event.currentTarget.open)}>
            <summary className="cursor-pointer list-none">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Grid2X2 className="h-4 w-4 text-forge-cyan" />
                  <div>
                    <p className="label">Frame cleanup</p>
                    <h3 className="text-lg font-bold">Pixel Snap</h3>
                  </div>
                </div>
                <span className="btn pointer-events-none">{pixelSnapOpen ? "Close Pixel Snap" : "Open Pixel Snap"}</span>
              </div>
            </summary>
            <div className="mt-4">
              <PixelSnapStudio
                project={project}
                characters={characters}
                animations={animations}
                onChanged={onChanged}
                selectedCharacterId={selectedCharacter.id}
                lockSelectedCharacter
                defaultSelectedAnimationId={selectedAnimationId === "all" ? selectedCharacterAnimations[0]?.id ?? "" : selectedAnimationId}
                title={`${selectedCharacter.name} Pixel Snap`}
                hint="Clean AI-generated frames for this character with palette quantization, hard alpha, and true-pixel block snapping."
              />
            </div>
          </details>
        </section>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {characters.map((character) => {
              const previewAnimation = cardPreviewAnimations.get(character.id);
              return (
                <button
                  key={character.id}
                  className="character-gallery-card panel group overflow-hidden p-0 transition hover:border-forge-cyan hover:shadow-[0_0_28px_rgba(45,247,212,0.16)]"
                  onClick={() => setSelectedCharacterId(character.id)}
                  aria-label={`Open ${character.name} animation lab`}
                  title={character.name}
                >
                  <div className="checkerboard grid aspect-square place-items-center">
                    {previewAnimation ? (
                      <AnimationPlaybackCanvas
                        animation={previewAnimation}
                        canvasSize={canvasSize}
                        playing
                        frameless
                        pauseWhenOffscreen
                        className="h-full w-full bg-transparent transition duration-200 group-hover:scale-105"
                      />
                    ) : character.normalized_image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={character.normalized_image_url} alt="" className="max-h-full max-w-full object-contain transition duration-200 [image-rendering:pixelated] group-hover:scale-105" />
                    ) : (
                      <span className="sr-only">{character.name}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <UploadCharacter projectId={projectId} canvasSize={canvasSize} onUploaded={onChanged} />
          <details className="panel p-4" open={characterImportOpen} onToggle={(event) => setCharacterImportOpen(event.currentTarget.open)}>
            <summary className="cursor-pointer list-none">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="label">Character importer</p>
                  <h3 className="mt-1 text-lg font-bold">ZIP pack or spritesheet</h3>
                </div>
                <span className="btn pointer-events-none">{characterImportOpen ? "Close importer" : "Import character"}</span>
              </div>
            </summary>
            <div className="mt-4">
              <SpritesheetImporter
                projectId={projectId}
                characterId={null}
                canvasSize={canvasSize}
                animations={animations}
                onChanged={onChanged}
                onBeforeChange={onBeforeChange}
                createCharacter
                title="Import a character pack"
              />
            </div>
          </details>
          <AssetGenerator projectId={projectId} canvasSize={canvasSize} onSaved={onChanged} />
        </>
      )}

      {previewManifest && (
        <div className="panel p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="label">Manifest preview</p>
              <h3 className="mt-1 text-lg font-bold">{previewCharacter?.name}</h3>
            </div>
            <select className="field w-full sm:w-56" value={previewPreset} onChange={(event) => setPreviewPreset(event.target.value as ExportPreset)}>
              <option value="generic">Generic</option>
              <option value="godot4">Godot 4</option>
              <option value="unity">Unity</option>
            </select>
          </div>
          <pre className="max-h-96 overflow-auto rounded-md border border-forge-line bg-[#070a0f] p-4 text-xs leading-5 text-forge-muted">
            {JSON.stringify(previewManifest, null, 2)}
          </pre>
        </div>
      )}

    </section>
  );
}

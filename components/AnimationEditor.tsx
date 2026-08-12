"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowLeftRight, ArrowUp, Download, Plus, RotateCcw, Stamp, Trash2 } from "lucide-react";
import { AnimationPromptGenerator } from "@/components/AnimationPromptGenerator";
import { FrameUploader } from "@/components/FrameUploader";
import { AnimationPlaybackCanvas } from "@/components/SpritePreview";
import { VideoFrameImporter } from "@/components/VideoFrameImporter";
import { flipImageHorizontally } from "@/lib/frameTransforms";
import { isAnimationExportReady } from "@/lib/manifests";
import { animationStorageRoot } from "@/lib/storagePaths";
import { requireSupabase } from "@/lib/supabase";
import type { Animation, AnimationFrame, CanvasSize, Character } from "@/types";

export type AnimationWithFrames = Animation & { frames: AnimationFrame[] };

const presets = ["idle", "walk", "run", "jump", "dash", "light_attack", "heavy_attack", "special_ability", "hurt", "death", "secondary_death", "tertiary_death", "custom"];
const directions = ["right", "left", "up", "down", "front", "back"];

export function AnimationEditor({
  projectId,
  canvasSize,
  character,
  characters,
  animations,
  projectStyle,
  onChanged,
  onBeforeChange,
  selectedCharacterId: selectedCharacterIdProp,
  onSelectedCharacterIdChange,
  lockSelectedCharacter = false,
  headingLabel = "Animations",
  headingHint,
  focusedAnimationId = "all"
}: {
  projectId: string;
  canvasSize: CanvasSize;
  character?: Character | null;
  characters: Character[];
  animations: AnimationWithFrames[];
  projectStyle?: string | null;
  onChanged: () => void | Promise<void>;
  onBeforeChange?: (label: string) => void;
  selectedCharacterId?: string;
  onSelectedCharacterIdChange?: (characterId: string) => void;
  lockSelectedCharacter?: boolean;
  headingLabel?: string;
  headingHint?: string;
  focusedAnimationId?: string;
}) {
  const [name, setName] = useState("idle");
  const [direction, setDirection] = useState("right");
  const [localSelectedCharacterId, setLocalSelectedCharacterId] = useState(character?.id ?? characters[0]?.id ?? "unassigned");
  const selectedCharacterId = selectedCharacterIdProp ?? localSelectedCharacterId;
  const [error, setError] = useState("");
  const [selectedFrameIds, setSelectedFrameIds] = useState<string[]>([]);
  const [animationStatus, setAnimationStatus] = useState<Record<string, string>>({});
  const [pendingDeleteAnimationId, setPendingDeleteAnimationId] = useState("");
  const [pendingBakeAnimationId, setPendingBakeAnimationId] = useState("");
  const [pendingFlipAnimationId, setPendingFlipAnimationId] = useState("");
  const [restoringPreScale, setRestoringPreScale] = useState(false);
  const [createPanelOpen, setCreatePanelOpen] = useState(false);
  const [openAnimationIds, setOpenAnimationIds] = useState<string[]>(focusedAnimationId !== "all" ? [focusedAnimationId] : []);
  const unassignedCount = animations.filter((animation) => !animation.character_id).length;
  const baseVisibleAnimations = useMemo(
    () => animations.filter((animation) => selectedCharacterId === "unassigned" ? !animation.character_id : animation.character_id === selectedCharacterId),
    [animations, selectedCharacterId]
  );
  const visibleAnimations = useMemo(
    () => focusedAnimationId === "all" ? baseVisibleAnimations : baseVisibleAnimations.filter((animation) => animation.id === focusedAnimationId),
    [baseVisibleAnimations, focusedAnimationId]
  );
  const visibleFrameCount = useMemo(() => visibleAnimations.reduce((sum, animation) => sum + animation.frames.length, 0), [visibleAnimations]);
  const selectedCharacter = characters.find((item) => item.id === selectedCharacterId) ?? null;
  const animationAlreadyExists = baseVisibleAnimations.some((animation) => animation.name === name && animation.direction === direction);
  const hasScaledFrames = visibleAnimations.some((animation) => animation.frames.some((frame) => frame.image_url.includes("/preview-scale-")));

  const chooseCharacter = useCallback((characterId: string) => {
    setLocalSelectedCharacterId(characterId);
    onSelectedCharacterIdChange?.(characterId);
  }, [onSelectedCharacterIdChange]);

  useEffect(() => {
    if (selectedCharacterId === "unassigned" && unassignedCount > 0) return;
    if (characters.some((item) => item.id === selectedCharacterId)) return;
    chooseCharacter(characters[0]?.id ?? "unassigned");
  }, [characters, chooseCharacter, selectedCharacterId, unassignedCount]);

  useEffect(() => {
    if (focusedAnimationId === "all") return;
    setOpenAnimationIds((current) => current.includes(focusedAnimationId) ? current : [...current, focusedAnimationId]);
  }, [focusedAnimationId]);

  async function refreshInPlace() {
    const scrollY = window.scrollY;
    await onChanged();
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: scrollY });
    });
  }

  async function createAnimation() {
    setError("");
    if (animationAlreadyExists) {
      setError(`${name}_${direction} already exists for this character. Use the existing set or delete the duplicate first.`);
      return;
    }

    try {
      const client = requireSupabase();
      const { error: insertError } = await client.from("animations").insert({
        project_id: projectId,
        character_id: selectedCharacterId === "unassigned" ? null : selectedCharacterId,
        name,
        direction,
        fps: 12,
        loop: true,
        loop_start: 0,
        loop_end: 0
      });
      if (insertError) throw insertError;
      await refreshInPlace();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create animation.");
    }
  }

  async function deleteAnimationSet(animation: AnimationWithFrames) {
    if (pendingDeleteAnimationId !== animation.id) {
      setPendingDeleteAnimationId(animation.id);
      setStatus(animation.id, "Press Confirm delete set to remove this animation.");
      return;
    }

    setStatus(animation.id, "Deleting animation set...");
    onBeforeChange?.(`Undo deleted ${animation.name}_${animation.direction}`);
    const client = requireSupabase();
    const { error: frameError } = await client.from("frames").delete().eq("animation_id", animation.id);
    if (frameError) throw frameError;
    const { error: animationError } = await client.from("animations").delete().eq("id", animation.id);
    if (animationError) throw animationError;
    setSelectedFrameIds((current) => current.filter((id) => !animation.frames.some((frame) => frame.id === id)));
    setPendingDeleteAnimationId("");
    await refreshInPlace();
  }

  async function updateAnimation(animationId: string, values: Partial<Animation>) {
    const client = requireSupabase();
    await client.from("animations").update(values).eq("id", animationId);
    await refreshInPlace();
  }

  async function updateAnimationIdentity(animation: AnimationWithFrames, values: Pick<Partial<Animation>, "name" | "direction">) {
    const nextName = values.name?.trim() || animation.name;
    const nextDirection = values.direction ?? animation.direction;
    const duplicate = animations.some((item) => (
      item.id !== animation.id &&
      item.character_id === animation.character_id &&
      item.name === nextName &&
      item.direction === nextDirection
    ));

    if (duplicate) {
      const message = `${nextName}_${nextDirection} already exists for this character.`;
      setStatus(animation.id, message);
      setError(message);
      return;
    }

    await updateAnimation(animation.id, {
      name: nextName,
      direction: nextDirection
    });
  }

  function frameNumberFromStorageName(name: string) {
    const match = name.match(/(?:^|[-_])(\d{3})(?:[-_])/);
    return match?.[1] ?? null;
  }

  async function restorePreScaleFrames() {
    if (!hasScaledFrames) return;

    setRestoringPreScale(true);
    setError("");
    onBeforeChange?.(`Undo restored pre-scale frames for ${selectedCharacter?.name ?? "character"}`);

    try {
      const client = requireSupabase();
      let restoredCount = 0;

      for (const animation of visibleAnimations) {
        const scaledFrames = animation.frames.filter((frame) => frame.image_url.includes("/preview-scale-"));
        if (scaledFrames.length === 0) continue;

        setStatus(animation.id, `Finding pre-scale files for ${animation.name}_${animation.direction}...`);
        const { data, error: listError } = await client.storage
          .from("sprite-assets")
          .list(animationStorageRoot(animation), {
            limit: 1000,
            sortBy: { column: "updated_at", order: "desc" }
          });
        if (listError) throw listError;

        const latestByIndex = new Map<string, string>();
        for (const item of data ?? []) {
          if (!item.name.endsWith(".png")) continue;
          if (item.name.startsWith("preview-scale-")) continue;
          const frameNumber = frameNumberFromStorageName(item.name);
          if (!frameNumber || latestByIndex.has(frameNumber)) continue;
          latestByIndex.set(frameNumber, item.name);
        }

        const updates = scaledFrames
          .map((frame) => {
            const frameNumber = String(frame.frame_index).padStart(3, "0");
            const restoreName = latestByIndex.get(frameNumber);
            if (!restoreName) return null;
            const path = `${animationStorageRoot(animation)}/${restoreName}`;
            return {
              frame,
              imageUrl: client.storage.from("sprite-assets").getPublicUrl(path).data.publicUrl
            };
          })
          .filter((item): item is { frame: AnimationFrame; imageUrl: string } => item !== null);

        for (const update of updates) {
          const { error: updateError } = await client
            .from("frames")
            .update({ image_url: update.imageUrl })
            .eq("id", update.frame.id);
          if (updateError) throw updateError;
          restoredCount += 1;
        }

        setStatus(animation.id, updates.length > 0 ? `Restored ${updates.length} pre-scale frames.` : "No pre-scale files found for this set.");
      }

      setError("");
      if (restoredCount === 0) {
        setError("Could not find pre-scale frame files to restore.");
      }
      await refreshInPlace();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not restore pre-scale frames.");
    } finally {
      setRestoringPreScale(false);
    }
  }

  function setStatus(animationId: string, message: string) {
    setAnimationStatus((current) => ({ ...current, [animationId]: message }));
  }

  async function runAnimationAction(animation: AnimationWithFrames, action: () => Promise<void>) {
    setError("");
    try {
      await action();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Animation action failed.";
      setStatus(animation.id, message);
      setError(message);
    }
  }

  async function bakeAnimation(animation: AnimationWithFrames) {
    if (pendingBakeAnimationId !== animation.id) {
      const selected = animation.frames.filter((frame) => selectedFrameIds.includes(frame.id));
      setPendingBakeAnimationId(animation.id);
      setStatus(animation.id, selected.length > 0 ? `Press Confirm bake to keep ${selected.length} selected frames and remove the rest.` : "Press Confirm bake to compact and renumber this set.");
      return;
    }

    setPendingBakeAnimationId("");
    setStatus(animation.id, "Baking animation...");
    onBeforeChange?.(`Undo bake ${animation.name}_${animation.direction}`);
    const client = requireSupabase();
    const selected = animation.frames.filter((frame) => selectedFrameIds.includes(frame.id));
    const keeping = selected.length > 0 ? selected : animation.frames;
    const ordered = [...keeping].sort((a, b) => a.frame_index - b.frame_index);
    const keepIds = new Set(keeping.map((frame) => frame.id));
    const removing = selected.length > 0 ? animation.frames.filter((frame) => !keepIds.has(frame.id)) : [];

    if (removing.length > 0) {
      await client.from("frames").delete().in("id", removing.map((frame) => frame.id));
    }

    await Promise.all(ordered.map((frame, index) => client.from("frames").update({ frame_index: index }).eq("id", frame.id)));
    const loopStart = Math.min(Math.max(0, animation.loop_start), Math.max(0, ordered.length - 1));
    const rawLoopEnd = animation.loop_end ?? ordered.length - 1;
    const loopEnd = rawLoopEnd <= loopStart && ordered.length > 1
      ? ordered.length - 1
      : Math.min(Math.max(loopStart, rawLoopEnd), Math.max(0, ordered.length - 1));
    await client.from("animations").update({ loop_start: loopStart, loop_end: loopEnd }).eq("id", animation.id);
    setSelectedFrameIds((current) => current.filter((id) => keepIds.has(id)));
    setStatus(animation.id, `Baked ${ordered.length} frames. Export-ready.`);
    await refreshInPlace();
  }

  function mirroredDirection(direction: string) {
    if (direction === "right") return "left";
    if (direction === "left") return "right";
    return `${direction}_flipped`;
  }

  async function createFlippedAnimation(animation: AnimationWithFrames) {
    const ordered = [...animation.frames].sort((a, b) => a.frame_index - b.frame_index);
    if (ordered.length === 0) return;

    const targetDirection = mirroredDirection(animation.direction);
    const existingTarget = animations.find((item) => (
      item.character_id === animation.character_id &&
      item.name === animation.name &&
      item.direction === targetDirection
    ));

    if (pendingFlipAnimationId !== animation.id) {
      setPendingFlipAnimationId(animation.id);
      setStatus(animation.id, existingTarget?.frames.length ? `Press Confirm flip to replace ${existingTarget.name}_${existingTarget.direction}.` : `Press Confirm flip to create ${animation.name}_${targetDirection}.`);
      return;
    }

    setPendingFlipAnimationId("");
    onBeforeChange?.(`Undo flip ${animation.name}_${animation.direction}`);
    if (existingTarget?.frames.length) {
      setStatus(animation.id, `Replacing ${existingTarget.name}_${existingTarget.direction}...`);
    }

    setStatus(animation.id, `Flipping ${ordered.length} frames to ${targetDirection}...`);
    const client = requireSupabase();
    let targetAnimation: Animation = existingTarget ?? animation;

    if (!existingTarget) {
      const { data, error: animationError } = await client
        .from("animations")
        .insert({
          project_id: animation.project_id,
          character_id: animation.character_id,
          name: animation.name,
          direction: targetDirection,
          fps: animation.fps,
          loop: animation.loop,
          loop_start: animation.loop_start,
          loop_end: animation.loop_end
        })
        .select("*")
        .single();
      if (animationError) throw animationError;
      targetAnimation = data as Animation;
    } else if (existingTarget.frames.length > 0) {
      const { error: deleteError } = await client.from("frames").delete().in("id", existingTarget.frames.map((frame) => frame.id));
      if (deleteError) throw deleteError;
      const { error: updateError } = await client
        .from("animations")
        .update({
          fps: animation.fps,
          loop: animation.loop,
          loop_start: animation.loop_start,
          loop_end: animation.loop_end
        })
        .eq("id", existingTarget.id);
      if (updateError) throw updateError;
    }

    const rows = [];
    for (const [index, frame] of ordered.entries()) {
      setStatus(animation.id, `Flipping frame ${index + 1} of ${ordered.length}...`);
      const flipped = await flipImageHorizontally(frame.image_url, canvasSize);
      const path = `${animationStorageRoot(targetAnimation)}/flipped-${animation.direction}-${String(index).padStart(3, "0")}-${crypto.randomUUID()}.png`;
      const upload = await client.storage.from("sprite-assets").upload(path, flipped, {
        contentType: "image/png",
        upsert: true
      });
      if (upload.error) throw upload.error;

      rows.push({
        animation_id: targetAnimation.id,
        frame_index: index,
        image_url: client.storage.from("sprite-assets").getPublicUrl(path).data.publicUrl,
        width: frame.width,
        height: frame.height,
        pivot_x: Math.max(0, canvasSize - frame.pivot_x),
        pivot_y: frame.pivot_y
      });
    }

    const { error: frameError } = await client.from("frames").insert(rows);
    if (frameError) throw frameError;
    setStatus(animation.id, `Created ${animation.name}_${targetDirection} from flipped ${animation.direction} frames.`);
    await refreshInPlace();
  }

  async function removeFrame(frameId: string) {
    onBeforeChange?.("Undo deleted frame");
    const client = requireSupabase();
    await client.from("frames").delete().eq("id", frameId);
    setSelectedFrameIds((current) => current.filter((id) => id !== frameId));
    await refreshInPlace();
  }

  async function removeSelectedFrames(animation: AnimationWithFrames) {
    const ids = animation.frames.map((frame) => frame.id).filter((id) => selectedFrameIds.includes(id));
    if (ids.length === 0) return;

    onBeforeChange?.(`Undo deleted ${ids.length} selected frame${ids.length === 1 ? "" : "s"}`);
    const client = requireSupabase();
    await client.from("frames").delete().in("id", ids);
    setSelectedFrameIds((current) => current.filter((id) => !ids.includes(id)));
    await refreshInPlace();
  }

  async function moveFrame(animation: AnimationWithFrames, frameId: string, directionDelta: -1 | 1) {
    const currentIndex = animation.frames.findIndex((frame) => frame.id === frameId);
    const targetIndex = currentIndex + directionDelta;
    const current = animation.frames[currentIndex];
    const target = animation.frames[targetIndex];
    if (!current || !target) return;

    const client = requireSupabase();
    await client.from("frames").update({ frame_index: target.frame_index }).eq("id", current.id);
    await client.from("frames").update({ frame_index: current.frame_index }).eq("id", target.id);
    await refreshInPlace();
  }

  function toggleFrame(frameId: string) {
    setSelectedFrameIds((current) => current.includes(frameId) ? current.filter((id) => id !== frameId) : [...current, frameId]);
  }

  function selectAnimationFrames(animation: AnimationWithFrames) {
    const ids = animation.frames.map((frame) => frame.id);
    setSelectedFrameIds((current) => Array.from(new Set([...current, ...ids])));
  }

  function clearAnimationSelection(animation: AnimationWithFrames) {
    const ids = new Set(animation.frames.map((frame) => frame.id));
    setSelectedFrameIds((current) => current.filter((id) => !ids.has(id)));
  }

  function commitNumber(event: React.FocusEvent<HTMLInputElement>, currentValue: number | null | undefined, onCommit: (value: number) => void) {
    const value = Number(event.currentTarget.value);
    if (!Number.isFinite(value) || value === (currentValue ?? 0)) return;
    void onCommit(value);
  }

  function commitText(event: React.FocusEvent<HTMLInputElement>, currentValue: string, onCommit: (value: string) => void) {
    const value = event.currentTarget.value.trim();
    if (!value || value === currentValue) {
      event.currentTarget.value = currentValue;
      return;
    }
    void onCommit(value);
  }

  function blurOnEnter(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.currentTarget.blur();
    }
  }

  function frameDownloadName(animation: AnimationWithFrames, frameIndex: number) {
    const safeAnimation = `${animation.name}_${animation.direction}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "animation";
    return `${safeAnimation}-frame-${String(frameIndex).padStart(3, "0")}.png`;
  }

  return (
    <section className="space-y-4">
      <div className="panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex-1">
            <p className="label">{headingLabel}</p>
            <h2 className="mt-1 text-lg font-bold">{visibleAnimations.length} set{visibleAnimations.length === 1 ? "" : "s"} · {visibleFrameCount} frames</h2>
          </div>
          {!lockSelectedCharacter && (
            <select className="field md:w-56" value={selectedCharacterId} onChange={(event) => chooseCharacter(event.target.value)}>
              {characters.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
              {unassignedCount > 0 && <option value="unassigned">Unassigned</option>}
              {characters.length === 0 && <option value="unassigned">No character yet</option>}
            </select>
          )}
          {hasScaledFrames && (
            <button className="btn" onClick={() => void restorePreScaleFrames()} disabled={restoringPreScale}>
              <RotateCcw className="h-4 w-4" />
              {restoringPreScale ? "Restoring..." : "Restore pre-scale frames"}
            </button>
          )}
        </div>
        {headingHint && <p className="mt-2 text-sm text-forge-muted">{headingHint}</p>}
        <details className="mt-3 border-t border-forge-line pt-3" open={createPanelOpen} onToggle={(event) => setCreatePanelOpen(event.currentTarget.open)}>
          <summary className="cursor-pointer list-none">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-bold">Create animation folder</span>
              <span className="btn pointer-events-none">{createPanelOpen ? "Close" : "Add folder"}</span>
            </div>
          </summary>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="flex-1">
              <span className="label">Animation type</span>
              <select className="field mt-1" value={name} onChange={(event) => setName(event.target.value)}>
                {presets.map((preset) => <option key={preset}>{preset}</option>)}
              </select>
            </label>
            <label className="flex-1">
              <span className="label">Direction</span>
              <select className="field mt-1" value={direction} onChange={(event) => setDirection(event.target.value)}>
                {directions.map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <button className="btn btn-primary" onClick={createAnimation} disabled={(characters.length === 0 && selectedCharacterId !== "unassigned") || animationAlreadyExists}>
              <Plus className="h-4 w-4" />
              {animationAlreadyExists ? "Already exists" : "Create folder"}
            </button>
          </div>
        </details>
        {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
      </div>

      {visibleAnimations.length === 0 && (
        <div className="panel p-5 text-sm text-forge-muted">
          No animation sets for this character yet.
        </div>
      )}

      {visibleAnimations.map((animation) => {
        const selectedInAnimation = animation.frames.filter((frame) => selectedFrameIds.includes(frame.id)).length;
        const exportReady = isAnimationExportReady(animation);
        const duplicateCount = baseVisibleAnimations.filter((item) => item.name === animation.name && item.direction === animation.direction).length;

        return (
          <details
            key={animation.id}
            className="panel overflow-hidden p-0"
            open={openAnimationIds.includes(animation.id)}
            onToggle={(event) => {
              const isOpen = event.currentTarget.open;
              setOpenAnimationIds((current) => (
                isOpen
                  ? current.includes(animation.id) ? current : [...current, animation.id]
                  : current.filter((id) => id !== animation.id)
              ));
            }}
          >
            <summary className="cursor-pointer list-none border-b border-forge-line bg-[#120a24] px-4 py-3 hover:bg-[#181032]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="label">Animation folder</p>
                  <h3 className="mt-1 text-lg font-bold">{animation.name}_{animation.direction}</h3>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  {duplicateCount > 1 && <span className="rounded bg-forge-ember/15 px-2 py-1 text-xs font-semibold text-forge-ember">duplicate</span>}
                  <span className="rounded bg-[#0b0816] px-2 py-1 text-forge-muted">{animation.frames.length} frames</span>
                  <span className={exportReady ? "rounded bg-forge-green/15 px-2 py-1 text-forge-green" : "rounded bg-forge-ember/15 px-2 py-1 text-forge-ember"}>
                    {exportReady ? "Export-ready" : "Needs bake"}
                  </span>
                </div>
              </div>
            </summary>

            <div className="space-y-4 p-4">
              <div className="grid gap-4 md:grid-cols-[16rem_1fr] xl:grid-cols-[18rem_1fr]">
                <div className="rounded-lg border border-forge-line bg-[#0b1018] p-3 text-sm text-forge-muted">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <p className="label">Live preview</p>
                    <span className="text-xs text-forge-cyan">{animation.fps} fps</span>
                  </div>
                  <AnimationPlaybackCanvas animation={animation} canvasSize={canvasSize} className="bg-[#0b1018]" />
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span>{animation.frames.length} frames</span>
                    <span className={exportReady ? "text-forge-green" : "text-forge-ember"}>{exportReady ? "Export-ready" : "Needs bake"}</span>
                  </div>
                  {animationStatus[animation.id] && <p className="mt-2 text-forge-cyan">{animationStatus[animation.id]}</p>}
                </div>

                <div className="space-y-3">
                  <div className="rounded-lg border border-forge-line bg-[#0b0816]/80 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="label mr-auto">Frame actions</p>
                      <span className="text-sm text-forge-muted">{selectedInAnimation} selected</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button className="btn" onClick={() => selectAnimationFrames(animation)} disabled={animation.frames.length === 0}>Select all</button>
                      <button className="btn btn-primary" onClick={() => void runAnimationAction(animation, () => bakeAnimation(animation))} disabled={animation.frames.length === 0}>
                        <Stamp className="h-4 w-4" />
                        {pendingBakeAnimationId === animation.id ? "Confirm bake" : "Bake"}
                      </button>
                      {pendingBakeAnimationId === animation.id && (
                        <button className="btn" onClick={() => {
                          setPendingBakeAnimationId("");
                          setStatus(animation.id, "");
                        }}>
                          Cancel
                        </button>
                      )}
                      <button className="btn" onClick={() => void runAnimationAction(animation, () => createFlippedAnimation(animation))} disabled={animation.frames.length === 0}>
                        <ArrowLeftRight className="h-4 w-4" />
                        {pendingFlipAnimationId === animation.id ? "Confirm flip" : "Flip to Left"}
                      </button>
                      {pendingFlipAnimationId === animation.id && (
                        <button className="btn" onClick={() => {
                          setPendingFlipAnimationId("");
                          setStatus(animation.id, "");
                        }}>
                          Cancel
                        </button>
                      )}
                      <button className="btn" onClick={() => clearAnimationSelection(animation)} disabled={selectedInAnimation === 0}>Clear selection</button>
                      <button className="btn border-red-400/60 text-red-200 hover:border-red-300" onClick={() => void runAnimationAction(animation, () => removeSelectedFrames(animation))} disabled={selectedInAnimation === 0}>
                        <Trash2 className="h-4 w-4" />
                        Delete selected
                      </button>
                      <FrameUploader animation={animation} frames={animation.frames} canvasSize={canvasSize} onChanged={refreshInPlace} />
                    </div>
                  </div>

                  <details className="rounded-lg border border-forge-line bg-[#0b0816]/80 p-3">
                    <summary className="cursor-pointer list-none">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="label">Advanced settings</p>
                          <p className="mt-1 text-sm text-forge-muted">Rename, timing, looping, and deletion</p>
                        </div>
                        <span className="text-forge-cyan"><span className="details-open-label">Close</span><span className="details-closed-label">Open</span></span>
                      </div>
                    </summary>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <label>
                        <span className="label">Animation type</span>
                        <input className="field mt-1" defaultValue={animation.name} onKeyDown={blurOnEnter} onBlur={(event) => commitText(event, animation.name, (name) => updateAnimationIdentity(animation, { name }))} />
                      </label>
                      <label>
                        <span className="label">Direction</span>
                        <select className="field mt-1" value={animation.direction} onChange={(event) => void updateAnimationIdentity(animation, { direction: event.target.value })}>
                          {directions.map((value) => <option key={value}>{value}</option>)}
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="label">FPS</span>
                        <input className="field" type="number" min={1} max={60} defaultValue={animation.fps} onKeyDown={blurOnEnter} onBlur={(event) => commitNumber(event, animation.fps, (fps) => updateAnimation(animation.id, { fps }))} />
                      </label>
                      <label className="space-y-1">
                        <span className="label">Loop</span>
                        <select className="field" value={animation.loop ? "yes" : "no"} onChange={(event) => updateAnimation(animation.id, { loop: event.target.value === "yes" })}>
                          <option value="yes">On</option>
                          <option value="no">Off</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="label">Loop start</span>
                        <input className="field" type="number" min={0} defaultValue={animation.loop_start} onKeyDown={blurOnEnter} onBlur={(event) => commitNumber(event, animation.loop_start, (loop_start) => updateAnimation(animation.id, { loop_start }))} />
                      </label>
                      <label className="space-y-1">
                        <span className="label">Loop end</span>
                        <input className="field" type="number" min={0} defaultValue={animation.loop_end ?? Math.max(0, animation.frames.length - 1)} onKeyDown={blurOnEnter} onBlur={(event) => commitNumber(event, animation.loop_end ?? Math.max(0, animation.frames.length - 1), (loop_end) => updateAnimation(animation.id, { loop_end }))} />
                      </label>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button className="btn border-red-400/60 text-red-200 hover:border-red-300" onClick={() => void runAnimationAction(animation, () => deleteAnimationSet(animation))}>
                        <Trash2 className="h-4 w-4" />
                        {pendingDeleteAnimationId === animation.id ? "Confirm delete set" : "Delete set"}
                      </button>
                      {pendingDeleteAnimationId === animation.id && (
                        <button className="btn" onClick={() => {
                          setPendingDeleteAnimationId("");
                          setStatus(animation.id, "");
                        }}>
                          Cancel delete
                        </button>
                      )}
                    </div>
                  </details>

                  <details className="rounded-lg border border-forge-line bg-[#0b0816]/80 p-3">
                    <summary className="cursor-pointer list-none">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="label">Advanced creation tools</p>
                          <p className="mt-1 text-sm text-forge-muted">Prompt generator and video frame import</p>
                        </div>
                        <span className="text-forge-cyan"><span className="details-open-label">Close</span><span className="details-closed-label">Open</span></span>
                      </div>
                    </summary>
                    <div className="mt-3 space-y-3">
                      <AnimationPromptGenerator animationName={animation.name} direction={animation.direction} canvasSize={canvasSize} projectStyle={projectStyle} character={selectedCharacter} />
                      <VideoFrameImporter animation={animation} frames={animation.frames} canvasSize={canvasSize} onChanged={refreshInPlace} />
                    </div>
                  </details>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-forge-line pt-3">
                <div>
                  <p className="label">Frames</p>
                  <p className="mt-1 text-sm text-forge-muted">Click checkboxes to select frames for actions.</p>
                </div>
                <span className="text-sm text-forge-cyan">{selectedInAnimation} selected</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {animation.frames.map((frame, index) => (
                  <div key={frame.id} className={selectedFrameIds.includes(frame.id) ? "rounded-md border border-forge-cyan bg-[#11172a] p-3 shadow-[0_0_22px_rgba(45,247,212,0.16)]" : "rounded-md border border-forge-line bg-[#0b1018] p-3"}>
                    <label className="mb-2 flex items-center justify-between gap-2 text-sm text-forge-muted">
                      <span>Frame {index}</span>
                      <input type="checkbox" checked={selectedFrameIds.includes(frame.id)} onChange={() => toggleFrame(frame.id)} />
                    </label>
                    <div className="checkerboard grid aspect-square place-items-center rounded border border-forge-line">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={frame.image_url} alt={`Frame ${index}`} className="h-full w-full object-contain [image-rendering:pixelated]" />
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">#{index}</span>
                      <div className="flex gap-1">
                        <a
                          className="btn px-2"
                          href={frame.image_url}
                          download={frameDownloadName(animation, index)}
                          onClick={(event) => event.stopPropagation()}
                          title="Download frame"
                        >
                          <Download className="h-4 w-4" />
                        </a>
                        <button className="btn px-2" onClick={() => void runAnimationAction(animation, () => moveFrame(animation, frame.id, -1))} disabled={index === 0} title="Move earlier">
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button className="btn px-2" onClick={() => void runAnimationAction(animation, () => moveFrame(animation, frame.id, 1))} disabled={index === animation.frames.length - 1} title="Move later">
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button className="btn px-2" onClick={() => void runAnimationAction(animation, () => removeFrame(frame.id))} title="Delete frame">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </details>
        );
      })}
    </section>
  );
}

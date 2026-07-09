"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckSquare, Grid2X2, WandSparkles, XSquare } from "lucide-react";
import type { AnimationWithFrames } from "@/components/AnimationEditor";
import { pixelSnapImage } from "@/lib/pixelSnap";
import { animationStorageRoot } from "@/lib/storagePaths";
import { requireSupabase } from "@/lib/supabase";
import type { Character, Project } from "@/types";

type PixelSnapSettings = {
  colors: number;
  alpha: number;
  block: number;
};

export function PixelSnapStudio({
  project,
  characters,
  animations,
  onChanged,
  selectedCharacterId: selectedCharacterIdProp,
  lockSelectedCharacter = false,
  defaultSelectedAnimationId = "",
  title = "Pixel Snap",
  hint = "Quantize AI frames into stricter sprite-ready pixels with hard alpha, nearest-neighbor scaling, and a fixed palette."
}: {
  project: Project;
  characters: Character[];
  animations: AnimationWithFrames[];
  onChanged: () => void | Promise<void>;
  selectedCharacterId?: string;
  lockSelectedCharacter?: boolean;
  defaultSelectedAnimationId?: string;
  title?: string;
  hint?: string;
}) {
  const [localSelectedCharacterId, setLocalSelectedCharacterId] = useState(selectedCharacterIdProp ?? characters[0]?.id ?? "unassigned");
  const selectedCharacterId = selectedCharacterIdProp ?? localSelectedCharacterId;
  const [selectedAnimationId, setSelectedAnimationId] = useState(defaultSelectedAnimationId);
  const [selectedFrameIds, setSelectedFrameIds] = useState<string[]>([]);
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [settings, setSettings] = useState<PixelSnapSettings>({ colors: 64, alpha: 96, block: 1 });
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [processing, setProcessing] = useState(false);

  const unassignedCount = animations.filter((animation) => !animation.character_id).length;
  const visibleAnimations = useMemo(
    () => animations.filter((animation) => selectedCharacterId === "unassigned" ? !animation.character_id : animation.character_id === selectedCharacterId),
    [animations, selectedCharacterId]
  );
  const selectedAnimation = visibleAnimations.find((animation) => animation.id === selectedAnimationId) ?? visibleAnimations[0] ?? null;
  const selectedInAnimation = selectedAnimation?.frames.filter((frame) => selectedFrameIds.includes(frame.id)).length ?? 0;

  useEffect(() => {
    if (selectedCharacterId === "unassigned" && unassignedCount > 0) return;
    if (characters.some((character) => character.id === selectedCharacterId)) return;
    if (!selectedCharacterIdProp) setLocalSelectedCharacterId(characters[0]?.id ?? "unassigned");
  }, [characters, selectedCharacterId, selectedCharacterIdProp, unassignedCount]);

  useEffect(() => {
    if (defaultSelectedAnimationId) {
      setSelectedAnimationId(defaultSelectedAnimationId);
    }
  }, [defaultSelectedAnimationId]);

  useEffect(() => {
    if (!selectedAnimation) {
      setSelectedAnimationId("");
      return;
    }
    if (selectedAnimation.id !== selectedAnimationId) {
      setSelectedAnimationId(selectedAnimation.id);
    }
  }, [selectedAnimation, selectedAnimationId]);

  useEffect(() => {
    setSelectedFrameIds((current) => {
      if (!selectedAnimation) return [];
      const frameIds = new Set(selectedAnimation.frames.map((frame) => frame.id));
      return current.filter((id) => frameIds.has(id));
    });
    setRange({ start: 0, end: Math.max(0, (selectedAnimation?.frames.length ?? 1) - 1) });
  }, [selectedAnimation]);

  async function refreshInPlace() {
    const scrollY = window.scrollY;
    await onChanged();
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: scrollY });
    });
  }

  function toggleFrame(frameId: string) {
    setSelectedFrameIds((current) => current.includes(frameId) ? current.filter((id) => id !== frameId) : [...current, frameId]);
  }

  function selectAllFrames() {
    if (!selectedAnimation) return;
    setSelectedFrameIds((current) => Array.from(new Set([...current, ...selectedAnimation.frames.map((frame) => frame.id)])));
  }

  function clearSelection() {
    if (!selectedAnimation) return;
    const ids = new Set(selectedAnimation.frames.map((frame) => frame.id));
    setSelectedFrameIds((current) => current.filter((id) => !ids.has(id)));
  }

  function selectRange() {
    if (!selectedAnimation) return;
    const start = Math.max(0, Math.min(range.start, range.end));
    const end = Math.min(selectedAnimation.frames.length - 1, Math.max(range.start, range.end));
    const ids = [...selectedAnimation.frames]
      .sort((a, b) => a.frame_index - b.frame_index)
      .filter((_frame, index) => index >= start && index <= end)
      .map((frame) => frame.id);
    setSelectedFrameIds((current) => Array.from(new Set([...current, ...ids])));
  }

  async function applyPixelSnap() {
    if (!selectedAnimation) return;
    setError("");
    setProcessing(true);

    const target = selectedAnimation.frames.filter((frame) => selectedFrameIds.includes(frame.id));
    const frames = (target.length > 0 ? target : selectedAnimation.frames).sort((a, b) => a.frame_index - b.frame_index);

    if (frames.length === 0) {
      setProcessing(false);
      return;
    }

    try {
      const client = requireSupabase();

      for (const [index, frame] of frames.entries()) {
        setStatus(`Pixel snapping frame ${index + 1} of ${frames.length}...`);
        const snapped = await pixelSnapImage(frame.image_url, {
          size: project.canvas_size,
          colorCount: settings.colors,
          alphaThreshold: settings.alpha,
          pixelSize: settings.block
        });
        const path = `${animationStorageRoot(selectedAnimation)}/pixel-snap-${String(frame.frame_index).padStart(3, "0")}-${crypto.randomUUID()}.png`;
        const upload = await client.storage.from("sprite-assets").upload(path, snapped, {
          contentType: "image/png",
          upsert: true
        });
        if (upload.error) throw upload.error;
        const imageUrl = client.storage.from("sprite-assets").getPublicUrl(path).data.publicUrl;
        const { error: updateError } = await client.from("frames").update({ image_url: imageUrl }).eq("id", frame.id);
        if (updateError) throw updateError;
      }

      setStatus(`Pixel snapped ${frames.length} frame${frames.length === 1 ? "" : "s"}.`);
      await refreshInPlace();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Pixel Snap failed.";
      setError(message);
      setStatus("");
    } finally {
      setProcessing(false);
    }
  }

  return (
    <section className="space-y-5">
      <div className="panel p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="label">True Pixel Stage</p>
            <h2 className="glow-text mt-1 text-2xl font-black">{title}</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-forge-muted">
              {hint}
            </p>
          </div>
          <button className="btn btn-primary" onClick={() => void applyPixelSnap()} disabled={processing || !selectedAnimation || selectedAnimation.frames.length === 0}>
            <WandSparkles className="h-4 w-4" />
            {processing ? "Processing..." : selectedInAnimation > 0 ? `Apply to ${selectedInAnimation}` : "Apply to all"}
          </button>
        </div>
        {(status || error) && (
          <div className="mt-4 rounded-md border border-forge-line bg-[#0b0816] px-3 py-2 text-sm">
            {status && <p className="text-forge-cyan">{status}</p>}
            {error && <p className="text-red-300">{error}</p>}
          </div>
        )}
      </div>

      <div className="grid gap-5 xl:grid-cols-[20rem_1fr]">
        <aside className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <Grid2X2 className="h-4 w-4 text-forge-cyan" />
            <h3 className="font-bold">Source</h3>
          </div>
          <div className="space-y-3">
            {!lockSelectedCharacter && (
              <label className="block">
                <span className="label">Character</span>
                <select className="field mt-1" value={selectedCharacterId} onChange={(event) => setLocalSelectedCharacterId(event.target.value)}>
                  {characters.map((character) => <option key={character.id} value={character.id}>{character.name}</option>)}
                  {unassignedCount > 0 && <option value="unassigned">Unassigned</option>}
                  {characters.length === 0 && <option value="unassigned">No character yet</option>}
                </select>
              </label>
            )}
            <label className="block">
              <span className="label">Animation</span>
              <select className="field mt-1" value={selectedAnimation?.id ?? ""} onChange={(event) => setSelectedAnimationId(event.target.value)} disabled={visibleAnimations.length === 0}>
                {visibleAnimations.map((animation) => (
                  <option key={animation.id} value={animation.id}>{animation.name}_{animation.direction} ({animation.frames.length})</option>
                ))}
                {visibleAnimations.length === 0 && <option value="">No animations</option>}
              </select>
            </label>
          </div>

          <div className="mt-5 space-y-3">
            <label className="block">
              <span className="label">Colors</span>
              <select className="field mt-1" value={settings.colors} onChange={(event) => setSettings((current) => ({ ...current, colors: Number(event.target.value) }))}>
                {[8, 16, 32, 64].map((count) => <option key={count} value={count}>{count}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="label">Alpha threshold</span>
              <input className="field mt-1" type="number" min={0} max={255} value={settings.alpha} onChange={(event) => setSettings((current) => ({ ...current, alpha: Number(event.target.value) }))} />
            </label>
            <label className="block">
              <span className="label">Pixel block</span>
              <select className="field mt-1" value={settings.block} onChange={(event) => setSettings((current) => ({ ...current, block: Number(event.target.value) }))}>
                {[1, 2, 4, 8].map((block) => <option key={block} value={block}>{block}x</option>)}
              </select>
            </label>
          </div>

          <p className="mt-4 text-xs leading-5 text-forge-muted">
            Originals stay in storage. SpriteForge updates frame records only after you click Apply.
          </p>
        </aside>

        <div className="panel p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="label">Frames</p>
              <h3 className="mt-1 text-xl font-bold">
                {selectedAnimation ? `${selectedAnimation.name}_${selectedAnimation.direction}` : "No animation selected"}
              </h3>
              <p className="mt-1 text-sm text-forge-muted">{selectedInAnimation} selected. If none are selected, Apply processes every frame in this animation.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn" onClick={selectAllFrames} disabled={!selectedAnimation || selectedAnimation.frames.length === 0}>
                <CheckSquare className="h-4 w-4" />
                Select all
              </button>
              <button className="btn" onClick={clearSelection} disabled={!selectedAnimation || selectedInAnimation === 0}>
                <XSquare className="h-4 w-4" />
                Clear
              </button>
            </div>
          </div>

          <div className="mt-4 grid gap-3 rounded-md border border-forge-line bg-[#0b0816] p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <label>
              <span className="label">Select range start</span>
              <input className="field mt-1" type="number" min={0} max={Math.max(0, (selectedAnimation?.frames.length ?? 1) - 1)} value={range.start} onChange={(event) => setRange((current) => ({ ...current, start: Number(event.target.value) }))} />
            </label>
            <label>
              <span className="label">Select range end</span>
              <input className="field mt-1" type="number" min={0} max={Math.max(0, (selectedAnimation?.frames.length ?? 1) - 1)} value={range.end} onChange={(event) => setRange((current) => ({ ...current, end: Number(event.target.value) }))} />
            </label>
            <button className="btn" onClick={selectRange} disabled={!selectedAnimation || selectedAnimation.frames.length === 0}>
              Select range
            </button>
          </div>

          {!selectedAnimation || selectedAnimation.frames.length === 0 ? (
            <div className="mt-5 rounded-md border border-forge-line bg-[#0b1018] p-5 text-sm text-forge-muted">
              Import or upload frames in this animation lab, then Pixel Snap will process the selected animation here.
            </div>
          ) : (
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {selectedAnimation.frames.map((frame, index) => (
                <button
                  key={frame.id}
                  type="button"
                  className={selectedFrameIds.includes(frame.id) ? "rounded-md border border-forge-cyan bg-[#11172a] p-3 text-left shadow-[0_0_22px_rgba(45,247,212,0.16)]" : "rounded-md border border-forge-line bg-[#0b1018] p-3 text-left hover:border-forge-cyan/60"}
                  onClick={() => toggleFrame(frame.id)}
                >
                  <div className="mb-2 flex items-center justify-between gap-2 text-sm text-forge-muted">
                    <span>Frame {index}</span>
                    <input type="checkbox" checked={selectedFrameIds.includes(frame.id)} onChange={() => toggleFrame(frame.id)} onClick={(event) => event.stopPropagation()} />
                  </div>
                  <div className="checkerboard grid aspect-square place-items-center rounded border border-forge-line">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={frame.image_url} alt={`Frame ${index}`} className="h-full w-full object-contain [image-rendering:pixelated]" />
                  </div>
                  <p className="mt-2 text-xs text-forge-muted">Pivot {frame.pivot_x}, {frame.pivot_y}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

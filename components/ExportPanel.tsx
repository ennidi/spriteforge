"use client";

import { useMemo, useState } from "react";
import { Download, FileJson, Image as ImageIcon, Package } from "lucide-react";
import { generateAtlas } from "@/lib/atlas";
import { generateSpritesheet } from "@/lib/spritesheet";
import { buildExportZip, downloadBlob } from "@/lib/zipExport";
import type { AnimationWithFrames } from "@/components/AnimationEditor";
import type { AnimationExportInput, CanvasSize, Character, ExportSettings, Project } from "@/types";

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "spriteforge";
}

function toExportInput(animations: AnimationWithFrames[], characters: Character[]): Array<AnimationExportInput & { characterId: string | null; characterName: string | null; characterSlug: string }> {
  return animations.map((animation) => ({
    name: animation.name,
    direction: animation.direction,
    fps: animation.fps,
    loop: animation.loop,
    loopStart: animation.loop_start,
    loopEnd: animation.loop_end ?? Math.max(0, animation.frames.length - 1),
    frames: animation.frames.map((frame) => ({
      imageUrl: frame.image_url,
      pivotX: frame.pivot_x,
      pivotY: frame.pivot_y
    })),
    characterId: animation.character_id,
    characterName: characters.find((character) => character.id === animation.character_id)?.name ?? (animation.character_id ? "Unknown character" : "Unassigned"),
    characterSlug: slug(characters.find((character) => character.id === animation.character_id)?.name ?? (animation.character_id ? "unknown-character" : "unassigned"))
  }));
}

export function ExportPanel({
  project,
  characters,
  animations,
  canvasSize
}: {
  project: Project;
  characters: Character[];
  animations: AnimationWithFrames[];
  canvasSize: CanvasSize;
}) {
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [selectedCharacterId, setSelectedCharacterId] = useState("all");
  const [settings, setSettings] = useState<ExportSettings>({
    includeSpritesheet: true,
    includeAtlas: true,
    includePresetManifest: true,
    includeFrames: true,
    includeProjectJson: true,
    imageName: "spritesheet.png",
    preset: "generic"
  });
  const unassignedCount = useMemo(() => animations.filter((animation) => !animation.character_id).length, [animations]);
  const selectedCharacter = characters.find((character) => character.id === selectedCharacterId) ?? null;
  const scopedAnimations = useMemo(() => {
    if (selectedCharacterId === "all") return animations;
    if (selectedCharacterId === "unassigned") return animations.filter((animation) => !animation.character_id);
    return animations.filter((animation) => animation.character_id === selectedCharacterId);
  }, [animations, selectedCharacterId]);
  const exportAnimations = useMemo(() => toExportInput(scopedAnimations, characters).filter((animation) => animation.frames.length > 0), [characters, scopedAnimations]);
  const atlas = useMemo(() => generateAtlas(exportAnimations, canvasSize, settings.imageName), [exportAnimations, canvasSize, settings.imageName]);
  const packName = selectedCharacter?.name ?? (selectedCharacterId === "unassigned" ? "Unassigned" : project.name);

  async function downloadSpritesheet() {
    setBusy("spritesheet");
    setStatus("Building spritesheet...");
    setError("");
    try {
      downloadBlob(await generateSpritesheet(exportAnimations, canvasSize), settings.imageName);
      setStatus("Spritesheet download started.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not build spritesheet.");
    } finally {
      setBusy("");
    }
  }

  function downloadAtlas() {
    const blob = new Blob([JSON.stringify(atlas, null, 2)], { type: "application/json" });
    downloadBlob(blob, "atlas.json");
  }

  function buildPresetManifest() {
    const base = {
      preset: settings.preset,
      project: {
        id: project.id,
        name: project.name,
        canvasSize,
        style: project.style
      },
      characterPack: selectedCharacter ? {
        id: selectedCharacter.id,
        name: selectedCharacter.name,
        originalImageUrl: selectedCharacter.original_image_url,
        normalizedImageUrl: selectedCharacter.normalized_image_url
      } : selectedCharacterId === "unassigned" ? {
        id: null,
        name: "Unassigned",
        originalImageUrl: null,
        normalizedImageUrl: null
      } : null,
      spritesheet: settings.imageName,
      animations: exportAnimations.map((animation) => ({
        key: `${animation.name}_${animation.direction}`,
        name: animation.name,
        direction: animation.direction,
        fps: animation.fps,
        loop: animation.loop,
        loopStart: animation.loopStart,
        loopEnd: animation.loopEnd,
        frameCount: animation.frames.length,
        frames: animation.frames.map((frame, index) => ({
          index,
          fileName: `${animation.name}_${animation.direction}_${String(index).padStart(3, "0")}.png`,
          pivotX: frame.pivotX,
          pivotY: frame.pivotY
        }))
      }))
    };

    if (settings.preset === "godot4") {
      return {
        ...base,
        engine: "Godot 4",
        importHint: {
          node: "AnimatedSprite2D",
          frameDurationSource: "fps",
          useSpriteFramesResource: true
        }
      };
    }

    if (settings.preset === "unity") {
      return {
        ...base,
        engine: "Unity",
        importHint: {
          textureType: "Sprite",
          spriteMode: "Multiple",
          animationClipFrameRateSource: "fps",
          pivotSource: "frame pivot"
        }
      };
    }

    return base;
  }

  function downloadPresetManifest() {
    const blob = new Blob([JSON.stringify(buildPresetManifest(), null, 2)], { type: "application/json" });
    downloadBlob(blob, `${settings.preset}-manifest.json`);
  }

  async function downloadZip() {
    setBusy("zip");
    setStatus(selectedCharacterId === "all" ? "Packing all characters into one project ZIP..." : `Packing ${packName}...`);
    setError("");
    try {
      const zip = await buildExportZip({
        project,
        characterPack: selectedCharacter,
        animations: exportAnimations,
        frameSize: canvasSize,
        settings,
        projectBundle: selectedCharacterId === "all",
        onProgress: setStatus
      });
      downloadBlob(zip, `${slug(packName)}-export.zip`);
      setStatus("ZIP download started.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not build ZIP export.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="grid gap-5 lg:grid-cols-[24rem_1fr]">
      <aside className="panel space-y-4 p-5">
        <div>
          <p className="label">Export</p>
          <h2 className="mt-1 text-xl font-bold">Build bundle</h2>
          <p className="mt-2 text-sm text-forge-muted">
            {selectedCharacterId === "all" ? "All characters exports one ZIP with a separate folder for each character." : "Single character exports one focused character pack."}
          </p>
        </div>
        <input className="field" value={settings.imageName} onChange={(event) => setSettings((current) => ({ ...current, imageName: event.target.value }))} />
        <label className="block space-y-2">
          <span className="label">Character pack</span>
          <select className="field" value={selectedCharacterId} onChange={(event) => setSelectedCharacterId(event.target.value)}>
            <option value="all">All characters</option>
            {characters.map((character) => {
              const count = animations.filter((animation) => animation.character_id === character.id && animation.frames.length > 0).length;
              return (
                <option key={character.id} value={character.id}>{character.name} ({count})</option>
              );
            })}
            {unassignedCount > 0 && <option value="unassigned">Unassigned ({unassignedCount})</option>}
          </select>
        </label>
        <label className="block space-y-2">
          <span className="label">Export preset</span>
          <select className="field" value={settings.preset} onChange={(event) => setSettings((current) => ({ ...current, preset: event.target.value as ExportSettings["preset"] }))}>
            <option value="generic">Generic JSON atlas</option>
            <option value="godot4">Godot 4-friendly manifest</option>
            <option value="unity">Unity-friendly manifest</option>
          </select>
        </label>
        {[
          ["includeSpritesheet", "spritesheet.png"],
          ["includeAtlas", "atlas.json"],
          ["includePresetManifest", "preset manifest"],
          ["includeFrames", "individual frame PNGs"],
          ["includeProjectJson", "project.json"]
        ].map(([key, label]) => (
          <label key={key} className="flex items-center justify-between gap-3 rounded-md border border-forge-line bg-[#0b1018] px-3 py-2 text-sm">
            {label}
            <input
              type="checkbox"
              checked={Boolean(settings[key as keyof ExportSettings])}
              onChange={(event) => setSettings((current) => ({ ...current, [key]: event.target.checked }))}
            />
          </label>
        ))}
        <div className="grid gap-2">
          <button className="btn" onClick={downloadSpritesheet} disabled={busy !== "" || exportAnimations.length === 0}>
            <ImageIcon className="h-4 w-4" />
            {busy === "spritesheet" ? "Building..." : "Download PNG"}
          </button>
          <button className="btn" onClick={downloadAtlas} disabled={exportAnimations.length === 0}>
            <FileJson className="h-4 w-4" />
            Download atlas
          </button>
          <button className="btn" onClick={downloadPresetManifest} disabled={exportAnimations.length === 0}>
            <FileJson className="h-4 w-4" />
            Download preset manifest
          </button>
          <button className="btn btn-primary" onClick={downloadZip} disabled={busy !== "" || exportAnimations.length === 0}>
            <Package className="h-4 w-4" />
            {busy === "zip" ? "Packing..." : selectedCharacterId === "all" ? "Download all characters ZIP" : "Download ZIP"}
          </button>
        </div>
        {(status || error) && (
          <div className="rounded-md border border-forge-line bg-[#0b1018] px-3 py-2 text-sm">
            {status && <p className="text-forge-cyan">{status}</p>}
            {error && <p className="text-red-300">{error}</p>}
          </div>
        )}
      </aside>
      <div className="panel p-5">
        <div className="mb-4 flex items-center gap-2">
          <Download className="h-5 w-5 text-forge-cyan" />
          <h3 className="text-lg font-bold">Atlas preview: {packName}</h3>
        </div>
        <pre className="max-h-[36rem] overflow-auto rounded-md border border-forge-line bg-[#070a0f] p-4 text-xs leading-5 text-forge-muted">
          {JSON.stringify(atlas, null, 2)}
        </pre>
      </div>
    </section>
  );
}

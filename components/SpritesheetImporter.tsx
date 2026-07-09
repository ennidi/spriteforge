"use client";

import { useMemo, useState } from "react";
import { FileJson, Grid2X2, Upload } from "lucide-react";
import { canvasToBlob, loadImage } from "@/lib/imageNormalize";
import { animationStorageRoot } from "@/lib/storagePaths";
import { requireSupabase } from "@/lib/supabase";
import type { Animation, AnimationFrame, CanvasSize, SpriteAtlas } from "@/types";
import type { AnimationWithFrames } from "@/components/AnimationEditor";

type AtlasFrame = SpriteAtlas["animations"][string]["frames"][number];

type ImportSlice = {
  frameIndex: number;
  x: number;
  y: number;
  w: number;
  h: number;
  pivotX?: number;
  pivotY?: number;
};

type ImportGroup = {
  name: string;
  direction: string;
  fps: number;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  slices: ImportSlice[];
};

function splitAnimationKey(key: string) {
  const match = key.match(/^(.*)_(left|right|up|down|front|back)$/);
  if (!match) return { name: key, direction: "right" };
  return { name: match[1], direction: match[2] };
}

async function readJsonFile<T>(file: File): Promise<T> {
  return JSON.parse(await file.text()) as T;
}

async function cropFrame(image: HTMLImageElement, slice: ImportSlice, canvasSize: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvasSize;
  canvas.height = canvasSize;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create a canvas context.");

  context.imageSmoothingEnabled = false;
  context.clearRect(0, 0, canvasSize, canvasSize);
  const scale = Math.min(canvasSize / slice.w, canvasSize / slice.h);
  const width = Math.max(1, Math.round(slice.w * scale));
  const height = Math.max(1, Math.round(slice.h * scale));
  const dx = Math.round((canvasSize - width) / 2);
  const dy = Math.round((canvasSize - height) / 2);
  context.drawImage(image, slice.x, slice.y, slice.w, slice.h, dx, dy, width, height);

  const pivotX = Math.round(dx + (slice.pivotX ?? slice.w / 2) * scale);
  const pivotY = Math.round(dy + (slice.pivotY ?? slice.h * 0.78) * scale);
  return {
    blob: await canvasToBlob(canvas),
    pivotX: Math.max(0, Math.min(canvasSize, pivotX)),
    pivotY: Math.max(0, Math.min(canvasSize, pivotY))
  };
}

export function SpritesheetImporter({
  projectId,
  characterId,
  canvasSize,
  animations,
  onChanged,
  onBeforeChange,
  createCharacter = false,
  title = "Import and organize sheet"
}: {
  projectId: string;
  characterId: string | null;
  canvasSize: CanvasSize;
  animations: AnimationWithFrames[];
  onChanged: () => void | Promise<void>;
  onBeforeChange?: (label: string) => void;
  createCharacter?: boolean;
  title?: string;
}) {
  const [characterName, setCharacterName] = useState("Imported character");
  const [sheetFile, setSheetFile] = useState<File | null>(null);
  const [atlasFile, setAtlasFile] = useState<File | null>(null);
  const [frameWidth, setFrameWidth] = useState<number>(canvasSize);
  const [frameHeight, setFrameHeight] = useState<number>(canvasSize);
  const [gridName, setGridName] = useState("imported");
  const [gridDirection, setGridDirection] = useState("right");
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const existingKeys = useMemo(() => new Set(animations.map((animation) => `${animation.character_id ?? "unassigned"}:${animation.name}_${animation.direction}`)), [animations]);

  async function buildImportGroups(image: HTMLImageElement): Promise<ImportGroup[]> {
    if (atlasFile) {
      const atlas = await readJsonFile<SpriteAtlas>(atlasFile);
      return Object.entries(atlas.animations ?? {}).map(([key, animation]) => {
        const identity = splitAnimationKey(key);
        return {
          ...identity,
          fps: animation.fps ?? 12,
          loop: animation.loop ?? true,
          loopStart: animation.loopStart ?? 0,
          loopEnd: animation.loopEnd ?? Math.max(0, animation.frames.length - 1),
          slices: animation.frames.map((frame: AtlasFrame, index) => ({
            frameIndex: index,
            x: frame.x,
            y: frame.y,
            w: frame.w,
            h: frame.h,
            pivotX: frame.pivotX,
            pivotY: frame.pivotY
          }))
        };
      }).filter((group) => group.slices.length > 0);
    }

    const columns = Math.floor(image.width / frameWidth);
    const rows = Math.floor(image.height / frameHeight);
    const slices: ImportSlice[] = [];
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        slices.push({
          frameIndex: slices.length,
          x: column * frameWidth,
          y: row * frameHeight,
          w: frameWidth,
          h: frameHeight
        });
      }
    }

    return [{
      name: gridName.trim() || "imported",
      direction: gridDirection.trim() || "right",
      fps: 12,
      loop: true,
      loopStart: 0,
      loopEnd: Math.max(0, slices.length - 1),
      slices
    }];
  }

  async function findOrCreateAnimation(group: ImportGroup, targetCharacterId: string | null) {
    const client = requireSupabase();
    const existing = animations.find((animation) => (
      animation.character_id === targetCharacterId &&
      animation.name === group.name &&
      animation.direction === group.direction
    ));

    if (existing) {
      if (replaceExisting && existing.frames.length > 0) {
        const { error: deleteError } = await client.from("frames").delete().in("id", existing.frames.map((frame) => frame.id));
        if (deleteError) throw deleteError;
      } else if (!replaceExisting) {
        const suffix = new Date().toISOString().slice(11, 19).replaceAll(":", "");
        const { data, error: insertError } = await client
          .from("animations")
          .insert({
            project_id: projectId,
            character_id: targetCharacterId,
            name: `${group.name}_import_${suffix}`,
            direction: group.direction,
            fps: group.fps || 12,
            loop: group.loop,
            loop_start: group.loopStart,
            loop_end: group.loopEnd
          })
          .select("*")
          .single();
        if (insertError) throw insertError;
        return data as Animation;
      }

      const { error: updateError } = await client
        .from("animations")
        .update({
          fps: group.fps || 12,
          loop: group.loop,
          loop_start: group.loopStart,
          loop_end: group.loopEnd
        })
        .eq("id", existing.id);
      if (updateError) throw updateError;
      return existing;
    }

    const { data, error: insertError } = await client
      .from("animations")
      .insert({
        project_id: projectId,
        character_id: targetCharacterId,
        name: group.name,
        direction: group.direction,
        fps: group.fps || 12,
        loop: group.loop,
        loop_start: group.loopStart,
        loop_end: group.loopEnd
      })
      .select("*")
      .single();
    if (insertError) throw insertError;
    return data as Animation;
  }

  async function importSpritesheet() {
    if (!sheetFile) return;
    setBusy(true);
    setError("");
    setStatus("Reading spritesheet...");
    onBeforeChange?.(createCharacter ? "Undo imported character" : "Undo spritesheet import");

    const sheetUrl = URL.createObjectURL(sheetFile);
    try {
      const client = requireSupabase();
      const image = await loadImage(sheetUrl);
      const groups = await buildImportGroups(image);
      if (groups.length === 0) throw new Error("No frames found to import.");

      let targetCharacterId = characterId;
      if (createCharacter) {
        targetCharacterId = crypto.randomUUID();
        const { error: characterError } = await client.from("characters").insert({
          id: targetCharacterId,
          project_id: projectId,
          name: characterName.trim() || "Imported character",
          original_image_url: null,
          normalized_image_url: null
        });
        if (characterError) throw characterError;
      }

      let importedFrames = 0;
      let firstFrameUrl = "";
      for (const [groupIndex, group] of groups.entries()) {
        if (group.slices.length === 0) continue;
        setStatus(`Preparing ${group.name}_${group.direction} (${groupIndex + 1} of ${groups.length})...`);
        const animation = await findOrCreateAnimation(group, targetCharacterId);
        const rows: Array<Omit<AnimationFrame, "id" | "created_at">> = [];

        for (const [index, slice] of group.slices.entries()) {
          setStatus(`Importing ${group.name}_${group.direction} frame ${index + 1} of ${group.slices.length}...`);
          const cropped = await cropFrame(image, slice, canvasSize);
          const path = `${animationStorageRoot(animation)}/sheet-${String(index).padStart(3, "0")}-${crypto.randomUUID()}.png`;
          const upload = await client.storage.from("sprite-assets").upload(path, cropped.blob, {
            contentType: "image/png",
            upsert: true
          });
          if (upload.error) throw upload.error;

          const imageUrl = client.storage.from("sprite-assets").getPublicUrl(path).data.publicUrl;
          if (!firstFrameUrl) firstFrameUrl = imageUrl;

          rows.push({
            animation_id: animation.id,
            frame_index: index,
            image_url: imageUrl,
            width: canvasSize,
            height: canvasSize,
            pivot_x: cropped.pivotX,
            pivot_y: cropped.pivotY
          });
        }

        const { error: frameError } = await client.from("frames").insert(rows);
        if (frameError) throw frameError;
        importedFrames += rows.length;
      }

      if (createCharacter && targetCharacterId && firstFrameUrl) {
        const { error: updateCharacterError } = await client
          .from("characters")
          .update({
            original_image_url: firstFrameUrl,
            normalized_image_url: firstFrameUrl
          })
          .eq("id", targetCharacterId);
        if (updateCharacterError) throw updateCharacterError;
      }

      setStatus(`Imported ${importedFrames} frames into ${groups.length} animation folder${groups.length === 1 ? "" : "s"}.`);
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not import spritesheet.");
      setStatus("");
    } finally {
      URL.revokeObjectURL(sheetUrl);
      setBusy(false);
    }
  }

  return (
    <div className="rounded-md border border-forge-line bg-[#0b0816] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="label">{createCharacter ? "Import character" : "Spritesheet import"}</p>
          <h3 className="mt-1 text-lg font-bold">{title}</h3>
        </div>
        {sheetFile && (
          <span className="rounded bg-[#18122f] px-2 py-1 text-xs text-forge-muted">
            {sheetFile.name}
          </span>
        )}
      </div>

      {createCharacter && (
        <label className="mb-3 block">
          <span className="label">Character name</span>
          <input className="field mt-1" value={characterName} onChange={(event) => setCharacterName(event.target.value)} />
        </label>
      )}

      <div className="grid gap-3 lg:grid-cols-4">
        <label className="lg:col-span-2">
          <span className="label">Spritesheet PNG</span>
          <input className="field mt-1" type="file" accept="image/png,image/webp" onChange={(event) => setSheetFile(event.target.files?.[0] ?? null)} />
        </label>
        <label className="lg:col-span-2">
          <span className="label">Atlas JSON</span>
          <input className="field mt-1" type="file" accept="application/json,.json" onChange={(event) => setAtlasFile(event.target.files?.[0] ?? null)} />
        </label>
      </div>

      {!atlasFile && (
        <div className="mt-3 grid gap-3 lg:grid-cols-4">
          <label>
            <span className="label">Frame width</span>
            <input className="field mt-1" type="number" min={1} value={frameWidth} onChange={(event) => setFrameWidth(Number(event.target.value))} />
          </label>
          <label>
            <span className="label">Frame height</span>
            <input className="field mt-1" type="number" min={1} value={frameHeight} onChange={(event) => setFrameHeight(Number(event.target.value))} />
          </label>
          <label>
            <span className="label">Animation type</span>
            <input className="field mt-1" value={gridName} onChange={(event) => setGridName(event.target.value)} />
          </label>
          <label>
            <span className="label">Direction</span>
            <input className="field mt-1" value={gridDirection} onChange={(event) => setGridDirection(event.target.value)} />
          </label>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className="btn btn-primary" onClick={() => void importSpritesheet()} disabled={busy || !sheetFile}>
          <Upload className="h-4 w-4" />
          {busy ? "Importing..." : createCharacter ? "Import character" : "Import spritesheet"}
        </button>
        <label className="flex items-center gap-2 text-sm text-forge-muted">
          <input type="checkbox" checked={replaceExisting} onChange={(event) => setReplaceExisting(event.target.checked)} />
          Replace matching folders
        </label>
        <span className="flex items-center gap-1 text-xs text-forge-muted">
          {atlasFile ? <FileJson className="h-3.5 w-3.5" /> : <Grid2X2 className="h-3.5 w-3.5" />}
          {atlasFile ? "Atlas will create animation folders." : "Grid import creates one folder."}
        </span>
      </div>

      {status && <p className="mt-3 text-sm text-forge-cyan">{status}</p>}
      {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
      {sheetFile && atlasFile && existingKeys.size > 0 && (
        <p className="mt-2 text-xs text-forge-muted">
          Matching folders are detected by animation type and direction for the selected character.
        </p>
      )}
    </div>
  );
}

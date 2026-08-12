"use client";

import { useState } from "react";
import { Images } from "lucide-react";
import { normalizeImageFile } from "@/lib/imageNormalize";
import { animationStorageRoot } from "@/lib/storagePaths";
import { requireSupabase } from "@/lib/supabase";
import { withSupabaseRetry } from "@/lib/supabaseRetry";
import type { Animation, AnimationFrame, CanvasSize } from "@/types";

export function FrameUploader({
  animation,
  frames,
  canvasSize,
  onChanged
}: {
  animation: Animation;
  frames: AnimationFrame[];
  canvasSize: CanvasSize;
  onChanged: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [draggingFrames, setDraggingFrames] = useState(false);
  const [error, setError] = useState("");

  async function upload(files: FileList) {
    setBusy(true);
    setError("");

    try {
      const client = requireSupabase();
      const startIndex = frames.length;
      const rows: Array<{
        animation_id: string;
        frame_index: number;
        image_url: string;
        width: CanvasSize;
        height: CanvasSize;
        pivot_x: number;
        pivot_y: number;
      }> = [];

      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        const normalized = await normalizeImageFile(file, canvasSize);
        const frameIndex = startIndex + index;
        const path = `${animationStorageRoot(animation)}/${String(frameIndex).padStart(3, "0")}-${crypto.randomUUID()}.png`;
        const uploadResult = await withSupabaseRetry(
          () => client.storage.from("sprite-assets").upload(path, normalized, {
            contentType: "image/png",
            upsert: true
          }),
          { onRetry: () => setError("Supabase is busy. Retrying frame upload...") }
        );
        if (uploadResult.error) throw uploadResult.error;

        rows.push({
          animation_id: animation.id,
          frame_index: frameIndex,
          image_url: client.storage.from("sprite-assets").getPublicUrl(path).data.publicUrl,
          width: canvasSize,
          height: canvasSize,
          pivot_x: Math.round(canvasSize / 2),
          pivot_y: Math.round(canvasSize * 0.78)
        });
      }

      const { error: insertError } = await withSupabaseRetry(
        () => client.from("frames").insert(rows),
        { onRetry: () => setError("Supabase is busy. Retrying frame save...") }
      );
      if (insertError) throw insertError;
      const newLastIndex = startIndex + rows.length - 1;
      const shouldExpandLoop = rows.length > 0 && (animation.loop_end == null || animation.loop_end <= Math.max(0, startIndex - 1));
      if (shouldExpandLoop) {
        const { error: loopError } = await withSupabaseRetry(
          () => client.from("animations").update({ loop_end: newLastIndex }).eq("id", animation.id),
          { onRetry: () => setError("Supabase is busy. Retrying animation update...") }
        );
        if (loopError) throw loopError;
      }
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Frame upload failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <label
      className={draggingFrames
        ? "flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-forge-cyan bg-[#15102a] px-3 py-3 text-sm font-medium text-forge-ink transition"
        : "flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-forge-line bg-[#0b1018] px-3 py-3 text-sm font-medium text-forge-muted transition hover:border-forge-cyan hover:text-forge-ink"
      }
      onDragEnter={(event) => {
        event.preventDefault();
        setDraggingFrames(true);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setDraggingFrames(true);
      }}
      onDragLeave={(event) => {
        event.preventDefault();
        setDraggingFrames(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setDraggingFrames(false);
        if (event.dataTransfer.files?.length) void upload(event.dataTransfer.files);
      }}
    >
      <Images className="h-4 w-4" />
      {busy ? "Normalizing frames..." : draggingFrames ? "Drop frames here" : "Upload or drop frames"}
      <input
        className="sr-only"
        type="file"
        multiple
        accept="image/png,image/webp,image/jpeg"
        disabled={busy}
        onChange={(event) => {
          if (event.target.files?.length) void upload(event.target.files);
        }}
      />
      {error && <span className="sr-only">{error}</span>}
    </label>
  );
}

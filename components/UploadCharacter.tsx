"use client";

import { useState } from "react";
import { UploadCloud } from "lucide-react";
import { characterStorageRoot } from "@/lib/storagePaths";
import { requireSupabase } from "@/lib/supabase";
import { withSupabaseRetry } from "@/lib/supabaseRetry";
import { normalizeImageFile } from "@/lib/imageNormalize";
import type { CanvasSize, Character } from "@/types";

export function UploadCharacter({
  projectId,
  canvasSize,
  existingCharacter,
  onUploaded
}: {
  projectId: string;
  canvasSize: CanvasSize;
  existingCharacter?: Character | null;
  onUploaded: () => void;
}) {
  const [name, setName] = useState(existingCharacter?.name ?? "Hero");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upload(file: File) {
    setBusy(true);
    setError("");

    try {
      const client = requireSupabase();
      const normalized = await normalizeImageFile(file, canvasSize);
      const characterId = existingCharacter?.id ?? crypto.randomUUID();
      const basePath = `${characterStorageRoot(projectId, characterId)}/base/${crypto.randomUUID()}`;
      const originalPath = `${basePath}-original-${file.name}`;
      const normalizedPath = `${basePath}-normalized.png`;

      const originalUpload = await withSupabaseRetry(
        () => client.storage.from("sprite-assets").upload(originalPath, file, { upsert: true }),
        { onRetry: () => setError("Supabase is busy. Retrying original upload...") }
      );
      if (originalUpload.error) throw originalUpload.error;

      const normalizedUpload = await withSupabaseRetry(
        () => client.storage.from("sprite-assets").upload(normalizedPath, normalized, {
          contentType: "image/png",
          upsert: true
        }),
        { onRetry: () => setError("Supabase is busy. Retrying normalized upload...") }
      );
      if (normalizedUpload.error) throw normalizedUpload.error;

      const originalUrl = client.storage.from("sprite-assets").getPublicUrl(originalPath).data.publicUrl;
      const normalizedUrl = client.storage.from("sprite-assets").getPublicUrl(normalizedPath).data.publicUrl;

      if (existingCharacter) {
        const { error: updateError } = await withSupabaseRetry(
          () => client
            .from("characters")
            .update({ name, original_image_url: originalUrl, normalized_image_url: normalizedUrl })
            .eq("id", existingCharacter.id),
          { onRetry: () => setError("Supabase is busy. Retrying character save...") }
        );
        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await withSupabaseRetry(
          () => client.from("characters").insert({
            id: characterId,
            project_id: projectId,
            name,
            original_image_url: originalUrl,
            normalized_image_url: normalizedUrl
          }),
          { onRetry: () => setError("Supabase is busy. Retrying character save...") }
        );
        if (insertError) throw insertError;
      }

      onUploaded();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel p-5">
      <div className="mb-4">
        <p className="label">Character</p>
        <h2 className="mt-1 text-xl font-bold">Base image</h2>
      </div>
      <div className="grid gap-4 md:grid-cols-[1fr_14rem]">
        <div className="space-y-3">
          <input className="field" value={name} onChange={(event) => setName(event.target.value)} placeholder="Character name" />
          <label className="flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-forge-line bg-[#0b1018] p-6 text-center transition hover:border-forge-cyan">
            <UploadCloud className="mb-3 h-8 w-8 text-forge-cyan" />
            <span className="font-semibold">Upload PNG character art</span>
            <span className="mt-1 text-sm text-forge-muted">Normalized to {canvasSize}x{canvasSize} transparent canvas</span>
            <input
              className="sr-only"
              type="file"
              accept="image/png,image/webp,image/jpeg"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
              }}
            />
          </label>
          {error && <p className="text-sm text-red-300">{error}</p>}
        </div>
        <div className="checkerboard grid aspect-square place-items-center rounded-md border border-forge-line">
          {existingCharacter?.normalized_image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={existingCharacter.normalized_image_url} alt={existingCharacter.name} className="max-h-full max-w-full object-contain [image-rendering:pixelated]" />
          ) : (
            <span className="text-sm text-forge-muted">No character</span>
          )}
        </div>
      </div>
    </section>
  );
}

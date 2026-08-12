"use client";

import { useState } from "react";
import { ImagePlus, Save, Sparkles } from "lucide-react";
import { assetStylePresets } from "@/lib/stylePresets";
import { normalizeImageFile, normalizeImageUrl } from "@/lib/imageNormalize";
import { characterStorageRoot } from "@/lib/storagePaths";
import { requireSupabase } from "@/lib/supabase";
import { withSupabaseRetry } from "@/lib/supabaseRetry";
import type { CanvasSize, Character } from "@/types";

async function dataUrlToFile(dataUrl: string, fileName: string) {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return new File([blob], fileName, { type: blob.type || "image/png" });
}

export function AssetGenerator({
  projectId,
  canvasSize,
  existingCharacter,
  onSaved
}: {
  projectId: string;
  canvasSize: CanvasSize;
  existingCharacter?: Character | null;
  onSaved: () => void | Promise<void>;
}) {
  const [reference, setReference] = useState<File | null>(null);
  const [assetName, setAssetName] = useState(existingCharacter?.name ?? "Generated Hero");
  const [assetType, setAssetType] = useState("full-body playable character sprite concept");
  const [styleId, setStyleId] = useState(assetStylePresets[0].id);
  const [details, setDetails] = useState("");
  const [image, setImage] = useState("");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function generateAsset() {
    if (!reference) return;
    setBusy("Generating asset...");
    setError("");

    try {
      const form = new FormData();
      form.append("reference", reference);
      form.append("styleId", styleId);
      form.append("assetType", assetType);
      form.append("details", details);
      form.append("size", "1024x1024");

      const response = await fetch("/api/generate-asset", {
        method: "POST",
        body: form
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error ?? "Generation failed.");
      }

      setImage(payload.image);
      setPrompt(payload.prompt);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Generation failed.");
    } finally {
      setBusy("");
    }
  }

  async function saveAsCharacter() {
    if (!image) return;
    setBusy("Saving generated asset...");
    setError("");

    try {
      const client = requireSupabase();
      const generatedFile = await dataUrlToFile(image, `${assetName || "generated-character"}.png`);
      const normalized = await normalizeImageUrl(image, canvasSize);
      const referenceNormalized = reference ? await normalizeImageFile(reference, canvasSize) : normalized;
      const characterId = existingCharacter?.id ?? crypto.randomUUID();
      const basePath = `${characterStorageRoot(projectId, characterId)}/base/generated-${crypto.randomUUID()}`;
      const originalPath = `${basePath}-original.png`;
      const normalizedPath = `${basePath}-normalized.png`;
      const referencePath = `${basePath}-reference.png`;

      const originalUpload = await withSupabaseRetry(
        () => client.storage.from("sprite-assets").upload(originalPath, generatedFile, {
          contentType: "image/png",
          upsert: true
        }),
        { onRetry: () => setBusy("Supabase is busy. Retrying save...") }
      );
      if (originalUpload.error) throw originalUpload.error;

      const normalizedUpload = await withSupabaseRetry(
        () => client.storage.from("sprite-assets").upload(normalizedPath, normalized, {
          contentType: "image/png",
          upsert: true
        }),
        { onRetry: () => setBusy("Supabase is busy. Retrying save...") }
      );
      if (normalizedUpload.error) throw normalizedUpload.error;

      await withSupabaseRetry(
        () => client.storage.from("sprite-assets").upload(referencePath, referenceNormalized, {
          contentType: "image/png",
          upsert: true
        }),
        { onRetry: () => setBusy("Supabase is busy. Retrying save...") }
      );

      const originalUrl = client.storage.from("sprite-assets").getPublicUrl(originalPath).data.publicUrl;
      const normalizedUrl = client.storage.from("sprite-assets").getPublicUrl(normalizedPath).data.publicUrl;

      if (existingCharacter) {
        const { error: updateError } = await withSupabaseRetry(
          () => client
            .from("characters")
            .update({ name: assetName, original_image_url: originalUrl, normalized_image_url: normalizedUrl })
            .eq("id", existingCharacter.id),
          { onRetry: () => setBusy("Supabase is busy. Retrying save...") }
        );
        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await withSupabaseRetry(
          () => client.from("characters").insert({
            id: characterId,
            project_id: projectId,
            name: assetName,
            original_image_url: originalUrl,
            normalized_image_url: normalizedUrl
          }),
          { onRetry: () => setBusy("Supabase is busy. Retrying save...") }
        );
        if (insertError) throw insertError;
      }

      await onSaved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save generated asset.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="panel p-5">
      <div className="mb-4 flex items-center gap-2">
        <Sparkles className="h-5 w-5 text-forge-cyan" />
        <div>
          <p className="label">AI asset maker</p>
          <h2 className="mt-1 text-xl font-bold">Generate from reference</h2>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="label">Asset name</span>
              <input className="field mt-1" value={assetName} onChange={(event) => setAssetName(event.target.value)} />
            </label>
            <label>
              <span className="label">Style</span>
              <select className="field mt-1" value={styleId} onChange={(event) => setStyleId(event.target.value)}>
                {assetStylePresets.map((style) => <option key={style.id} value={style.id}>{style.label}</option>)}
              </select>
            </label>
          </div>
          <label>
            <span className="label">Asset type</span>
            <input className="field mt-1" value={assetType} onChange={(event) => setAssetType(event.target.value)} />
          </label>
          <label>
            <span className="label">Reference image</span>
            <input className="field mt-1" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setReference(event.target.files?.[0] ?? null)} />
          </label>
          <label>
            <span className="label">Extra direction</span>
            <textarea className="field mt-1 min-h-20" value={details} onChange={(event) => setDetails(event.target.value)} placeholder="Example: blue jacket, oversized gloves, readable boots, heroic pose" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" onClick={generateAsset} disabled={!reference || Boolean(busy)}>
              <ImagePlus className="h-4 w-4" />
              {busy === "Generating asset..." ? "Generating..." : "Generate asset"}
            </button>
            <button className="btn" onClick={saveAsCharacter} disabled={!image || Boolean(busy)}>
              <Save className="h-4 w-4" />
              {busy === "Saving generated asset..." ? "Saving..." : "Save as character"}
            </button>
          </div>
          {prompt && (
            <details className="rounded-md border border-forge-line bg-[#0b0816] p-3 text-xs leading-5 text-forge-muted">
              <summary className="cursor-pointer text-forge-ink">Generation prompt</summary>
              <p className="mt-2">{prompt}</p>
            </details>
          )}
          {error && <p className="text-sm text-red-300">{error}</p>}
        </div>
        <div className="checkerboard grid aspect-square place-items-center rounded-md border border-forge-line">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt="Generated game asset" className="max-h-full max-w-full object-contain [image-rendering:pixelated]" />
          ) : (
            <span className="px-4 text-center text-sm text-forge-muted">Generated asset preview</span>
          )}
        </div>
      </div>
    </section>
  );
}

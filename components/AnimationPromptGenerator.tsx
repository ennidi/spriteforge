"use client";

import { useMemo, useState } from "react";
import { Clipboard, Wand2 } from "lucide-react";
import type { CanvasSize, Character } from "@/types";

const animationDetails: Record<string, string> = {
  idle: "subtle breathing idle loop, tiny weight shift, feet planted",
  walk: "clean side-view walk cycle, alternating steps, steady body height",
  run: "energetic run cycle, readable leg silhouettes, consistent stride",
  jump: "anticipation crouch, lift off, hang time, landing recovery",
  dash: "fast dash burst, strong anticipation, quick travel smear-free motion, recovery into stance",
  light_attack: "quick light attack motion, short wind-up, fast strike, snappy recovery",
  heavy_attack: "powerful heavy attack motion, bigger wind-up, forceful strike, heavier recovery",
  special_ability: "signature special ability animation, clear charge-up, readable action beat, return to stance",
  hurt: "short recoil hit reaction, body flinches backward, returns to stance",
  death: "dramatic but readable fall-down animation, final pose holds",
  secondary_death: "alternate death animation, different fall or collapse pose, final pose holds",
  tertiary_death: "third death animation variation, distinct defeat motion, final pose holds"
};

const directionLabels: Record<string, string> = {
  right: "side view facing right",
  left: "side view facing left",
  up: "back view facing upward",
  down: "front view facing downward",
  front: "front view",
  back: "back view"
};

export function AnimationPromptGenerator({
  animationName,
  direction,
  canvasSize,
  projectStyle,
  character
}: {
  animationName: string;
  direction: string;
  canvasSize: CanvasSize;
  projectStyle?: string | null;
  character?: Character | null;
}) {
  const [frameCount, setFrameCount] = useState(12);
  const [background, setBackground] = useState("pure green chroma key background (#00ff00)");
  const [tool, setTool] = useState("Grok Imagine");
  const [extra, setExtra] = useState("");
  const [copied, setCopied] = useState(false);

  const prompt = useMemo(() => {
    const movement = animationDetails[animationName] ?? `${animationName} animation loop`;
    const view = directionLabels[direction] ?? `${direction} direction`;
    const style = projectStyle?.trim() || "crisp pixel-art game sprite";
    const characterName = character?.name?.trim();
    const assetSpecific = characterName
      ? `Use the uploaded reference image for ${characterName}; preserve their exact outfit, colors, proportions, silhouette, hairstyle, accessories, and pose language.`
      : "Use the uploaded reference image as the exact character source; preserve the same outfit, colors, proportions, silhouette, and pose language.";

    return [
      `${style} animation of ${characterName ? characterName : "this exact character"}.`,
      assetSpecific,
      `${movement}.`,
      `${view}.`,
      `Full body visible, character centered, fixed orthographic camera, no zoom, no camera movement, no rotation.`,
      `Create a clean ${frameCount}-frame looping sprite animation for a ${canvasSize}x${canvasSize} spritesheet workflow.`,
      `${background}.`,
      "Keep the character scale consistent in every frame, with feet aligned to the same ground position.",
      "Clean silhouette, readable limbs, no motion blur, no particles, no shadows on the background, no scenery, no text, no watermark.",
      extra.trim()
    ].filter(Boolean).join(" ");
  }, [animationName, background, canvasSize, character, direction, extra, frameCount, projectStyle]);

  async function copyPrompt() {
    await navigator.clipboard.writeText(prompt);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  }

  return (
    <div className="mt-4 rounded-md border border-forge-line bg-[#100c20] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wand2 className="h-4 w-4 text-forge-cyan" />
          <h4 className="text-sm font-bold">Animation prompt generator</h4>
        </div>
        <span className="rounded bg-[#18122f] px-2 py-1 text-xs text-forge-muted">{tool}</span>
      </div>
      {character && (
        <div className="mb-3 flex items-center gap-3 rounded-md border border-forge-line bg-[#0b0816] p-2">
          {character.normalized_image_url && (
            <div className="checkerboard grid h-14 w-14 shrink-0 place-items-center rounded border border-forge-line">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={character.normalized_image_url} alt={character.name} className="h-full w-full object-contain [image-rendering:pixelated]" />
            </div>
          )}
          <div>
            <p className="label">Asset reference</p>
            <p className="text-sm font-semibold text-forge-ink">{character.name}</p>
          </div>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-[10rem_1fr_1fr]">
        <label>
          <span className="label">Frames</span>
          <input className="field mt-1" type="number" min={4} max={60} value={frameCount} onChange={(event) => setFrameCount(Number(event.target.value))} />
        </label>
        <label>
          <span className="label">Tool</span>
          <select className="field mt-1" value={tool} onChange={(event) => setTool(event.target.value)}>
            <option>Grok Imagine</option>
            <option>Kling</option>
            <option>PixVerse</option>
            <option>Hailuo</option>
            <option>Generic image-to-video</option>
          </select>
        </label>
        <label>
          <span className="label">Background</span>
          <select className="field mt-1" value={background} onChange={(event) => setBackground(event.target.value)}>
            <option>pure green chroma key background (#00ff00)</option>
            <option>pure blue chroma key background (#0000ff)</option>
            <option>flat white background</option>
            <option>flat black background</option>
            <option>transparent background if supported</option>
          </select>
        </label>
      </div>

      <label className="mt-3 block">
        <span className="label">Extra direction</span>
        <input className="field mt-1" value={extra} onChange={(event) => setExtra(event.target.value)} placeholder="Example: sword in right hand, tiny bounce, more cartoony" />
      </label>

      <div className="mt-3 rounded-md border border-forge-line bg-[#0b0816] p-3 text-sm leading-6 text-forge-ink">
        {prompt}
      </div>

      <button className="btn btn-primary mt-3" onClick={copyPrompt}>
        <Clipboard className="h-4 w-4" />
        {copied ? "Copied" : "Copy prompt"}
      </button>
    </div>
  );
}

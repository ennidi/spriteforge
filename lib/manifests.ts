import { animationKey } from "@/lib/atlas";
import type { Animation, AnimationFrame, CanvasSize, Character, Project } from "@/types";

export type AnimationWithFrameData = Animation & { frames: AnimationFrame[] };
export type ExportPreset = "generic" | "godot4" | "unity";

export function isAnimationExportReady(animation: AnimationWithFrameData) {
  if (animation.frames.length === 0) return false;
  const ordered = [...animation.frames].sort((a, b) => a.frame_index - b.frame_index);
  const compact = ordered.every((frame, index) => frame.frame_index === index);
  const loopEnd = animation.loop_end ?? ordered.length - 1;
  return compact && animation.loop_start >= 0 && loopEnd >= animation.loop_start && loopEnd < ordered.length;
}

export function buildCharacterManifest(input: {
  project: Project;
  character: Character;
  animations: AnimationWithFrameData[];
  preset?: ExportPreset;
}) {
  const preset = input.preset ?? "generic";
  const animations = input.animations
    .filter((animation) => animation.character_id === input.character.id)
    .map((animation) => {
      const frames = [...animation.frames].sort((a, b) => a.frame_index - b.frame_index);
      const key = animationKey(animation.name, animation.direction);
      const frameNames = frames.map((frame, index) => `${key}_${String(index).padStart(3, "0")}.png`);
      return {
        key,
        name: animation.name,
        direction: animation.direction,
        fps: animation.fps,
        loop: animation.loop,
        loopStart: animation.loop_start,
        loopEnd: animation.loop_end ?? Math.max(0, frames.length - 1),
        frameCount: frames.length,
        exportReady: isAnimationExportReady({ ...animation, frames }),
        frames: frames.map((frame, index) => ({
          index,
          frameIndex: frame.frame_index,
          fileName: frameNames[index],
          url: frame.image_url,
          pivotX: frame.pivot_x,
          pivotY: frame.pivot_y,
          width: frame.width,
          height: frame.height
        }))
      };
    });

  const base = {
    preset,
    character: {
      id: input.character.id,
      name: input.character.name,
      canvasSize: input.project.canvas_size as CanvasSize,
      style: input.project.style,
      imageUrl: input.character.normalized_image_url
    },
    animations
  };

  if (preset === "godot4") {
    return {
      ...base,
      engine: "Godot 4",
      importHint: {
        useAnimatedSprite2D: true,
        frameDurationSource: "fps",
        pivotSource: "pivotX/pivotY"
      }
    };
  }

  if (preset === "unity") {
    return {
      ...base,
      engine: "Unity",
      importHint: {
        textureType: "Sprite",
        spriteMode: "Multiple",
        pixelsPerUnit: input.project.canvas_size,
        pivotSource: "pivotX/pivotY"
      }
    };
  }

  return base;
}

export function downloadJson(data: unknown, fileName: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

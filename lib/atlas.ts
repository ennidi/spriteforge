import type { AnimationExportInput, SpriteAtlas } from "@/types";

export function animationKey(name: string, direction: string) {
  return `${name}_${direction}`.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

export function generateAtlas(animations: AnimationExportInput[], frameSize: number, imageName = "spritesheet.png"): SpriteAtlas {
  const atlas: SpriteAtlas = {
    image: imageName,
    frameWidth: frameSize,
    frameHeight: frameSize,
    animations: {}
  };

  animations.forEach((animation, row) => {
    atlas.animations[animationKey(animation.name, animation.direction)] = {
      fps: animation.fps,
      loop: animation.loop,
      loopStart: animation.loopStart,
      loopEnd: animation.loopEnd,
      frames: animation.frames.map((frame, column) => ({
        x: column * frameSize,
        y: row * frameSize,
        w: frameSize,
        h: frameSize,
        pivotX: frame.pivotX,
        pivotY: frame.pivotY
      }))
    };
  });

  return atlas;
}

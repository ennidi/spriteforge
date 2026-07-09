import { canvasToBlob, loadImage } from "@/lib/imageNormalize";
import type { AnimationExportInput } from "@/types";

export async function generateSpritesheet(animations: AnimationExportInput[], frameSize: number): Promise<Blob> {
  const populatedAnimations = animations.filter((animation) => animation.frames.length > 0);
  const maxFrameCount = Math.max(1, ...populatedAnimations.map((animation) => animation.frames.length));
  const canvas = document.createElement("canvas");
  canvas.width = maxFrameCount * frameSize;
  canvas.height = Math.max(1, populatedAnimations.length) * frameSize;

  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Could not create a spritesheet canvas.");
  }

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = false;

  const jobs = populatedAnimations.flatMap((animation, row) => (
    animation.frames.map((frame, column) => ({ frame, row, column }))
  ));
  const loaded: Array<{ image: HTMLImageElement; row: number; column: number }> = [];
  const concurrency = 16;

  for (let start = 0; start < jobs.length; start += concurrency) {
    const batch = jobs.slice(start, start + concurrency);
    const images = await Promise.all(batch.map(async ({ frame, row, column }) => {
      const image = await loadImage(frame.imageUrl);
      return { image, row, column };
    }));
    loaded.push(...images);
  }

  for (const { image, row, column } of loaded) {
    context.drawImage(image, column * frameSize, row * frameSize, frameSize, frameSize);
  }

  return await canvasToBlob(canvas);
}

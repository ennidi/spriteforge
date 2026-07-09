import { canvasToBlob, loadImage } from "@/lib/imageNormalize";

export async function flipImageHorizontally(imageUrl: string, canvasSize: number): Promise<Blob> {
  const image = await loadImage(imageUrl);
  const canvas = document.createElement("canvas");
  canvas.width = canvasSize;
  canvas.height = canvasSize;
  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Could not create flip canvas.");
  }

  context.clearRect(0, 0, canvasSize, canvasSize);
  context.imageSmoothingEnabled = false;
  context.translate(canvasSize, 0);
  context.scale(-1, 1);
  context.drawImage(image, 0, 0, canvasSize, canvasSize);

  return await canvasToBlob(canvas);
}

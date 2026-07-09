import { canvasToBlob, loadImage } from "@/lib/imageNormalize";

export async function removeTinyTransparentArtifacts(imageUrl: string, size: number): Promise<Blob> {
  const image = await loadImage(imageUrl);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true });

  if (!context) {
    throw new Error("Could not create cleanup canvas.");
  }

  context.clearRect(0, 0, size, size);
  context.imageSmoothingEnabled = false;
  context.drawImage(image, 0, 0, size, size);

  const imageData = context.getImageData(0, 0, size, size);
  const data = imageData.data;
  const alphaAt = (x: number, y: number) => data[(y * size + x) * 4 + 3];
  const alphaCopy = new Uint8ClampedArray(size * size);

  for (let index = 0; index < size * size; index += 1) {
    alphaCopy[index] = data[index * 4 + 3];
  }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const alphaIndex = y * size + x;
      const alpha = alphaCopy[alphaIndex];
      if (alpha === 0) continue;

      let neighbors = 0;
      for (let oy = -1; oy <= 1; oy += 1) {
        for (let ox = -1; ox <= 1; ox += 1) {
          if (ox === 0 && oy === 0) continue;
          const nx = x + ox;
          const ny = y + oy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          if (alphaAt(nx, ny) > 16) neighbors += 1;
        }
      }

      const dataIndex = alphaIndex * 4;
      if (alpha < 24 || neighbors <= 1) {
        data[dataIndex + 3] = 0;
      }
    }
  }

  context.putImageData(imageData, 0, 0);
  return await canvasToBlob(canvas);
}

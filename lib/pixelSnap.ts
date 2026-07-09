import { canvasToBlob, loadImage } from "@/lib/imageNormalize";

export type PixelSnapOptions = {
  size: number;
  colorCount: number;
  alphaThreshold: number;
  pixelSize: number;
};

type ColorBucket = {
  key: string;
  r: number;
  g: number;
  b: number;
  count: number;
};

function channelKey(value: number, step: number) {
  return Math.max(0, Math.min(255, Math.round(value / step) * step));
}

function buildPalette(data: Uint8ClampedArray, colorCount: number, alphaThreshold: number) {
  const buckets = new Map<string, ColorBucket>();
  const coarseStep = 32;

  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3] <= alphaThreshold) continue;

    const r = channelKey(data[index], coarseStep);
    const g = channelKey(data[index + 1], coarseStep);
    const b = channelKey(data[index + 2], coarseStep);
    const key = `${r},${g},${b}`;
    const bucket = buckets.get(key);

    if (bucket) {
      bucket.r += data[index];
      bucket.g += data[index + 1];
      bucket.b += data[index + 2];
      bucket.count += 1;
    } else {
      buckets.set(key, { key, r: data[index], g: data[index + 1], b: data[index + 2], count: 1 });
    }
  }

  return [...buckets.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, colorCount)
    .map((bucket) => ({
      r: Math.round(bucket.r / bucket.count),
      g: Math.round(bucket.g / bucket.count),
      b: Math.round(bucket.b / bucket.count)
    }));
}

function nearestColor(r: number, g: number, b: number, palette: Array<{ r: number; g: number; b: number }>) {
  let best = palette[0] ?? { r, g, b };
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const color of palette) {
    const distance = (r - color.r) ** 2 + (g - color.g) ** 2 + (b - color.b) ** 2;
    if (distance < bestDistance) {
      best = color;
      bestDistance = distance;
    }
  }

  return best;
}

export async function pixelSnapImage(imageUrl: string, options: PixelSnapOptions): Promise<Blob> {
  const image = await loadImage(imageUrl);
  const workSize = Math.max(1, Math.floor(options.size / Math.max(1, options.pixelSize)));
  const workCanvas = document.createElement("canvas");
  workCanvas.width = workSize;
  workCanvas.height = workSize;
  const workContext = workCanvas.getContext("2d", { willReadFrequently: true });

  if (!workContext) {
    throw new Error("Could not create pixel snap canvas.");
  }

  workContext.clearRect(0, 0, workSize, workSize);
  workContext.imageSmoothingEnabled = false;
  workContext.drawImage(image, 0, 0, workSize, workSize);

  const imageData = workContext.getImageData(0, 0, workSize, workSize);
  const data = imageData.data;
  const palette = buildPalette(data, options.colorCount, options.alphaThreshold);

  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3] <= options.alphaThreshold) {
      data[index + 3] = 0;
      continue;
    }

    data[index + 3] = 255;
    const color = nearestColor(data[index], data[index + 1], data[index + 2], palette);
    data[index] = color.r;
    data[index + 1] = color.g;
    data[index + 2] = color.b;
  }

  workContext.putImageData(imageData, 0, 0);

  const outputCanvas = document.createElement("canvas");
  outputCanvas.width = options.size;
  outputCanvas.height = options.size;
  const outputContext = outputCanvas.getContext("2d");

  if (!outputContext) {
    throw new Error("Could not create pixel snap output canvas.");
  }

  outputContext.clearRect(0, 0, options.size, options.size);
  outputContext.imageSmoothingEnabled = false;
  outputContext.drawImage(workCanvas, 0, 0, options.size, options.size);
  return await canvasToBlob(outputCanvas);
}

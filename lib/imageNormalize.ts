export async function normalizeImageFile(file: File, canvasSize: number): Promise<Blob> {
  const sourceUrl = URL.createObjectURL(file);

  try {
    return await normalizeImageUrl(sourceUrl, canvasSize);
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

export async function normalizeImageUrl(imageUrl: string, canvasSize: number, offsetX = 0, offsetY = 0): Promise<Blob> {
  const image = await loadImage(imageUrl);
  const canvas = document.createElement("canvas");
  canvas.width = canvasSize;
  canvas.height = canvasSize;

  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Could not create a canvas context.");
  }

  context.clearRect(0, 0, canvasSize, canvasSize);
  const scale = Math.min(canvasSize / image.width, canvasSize / image.height);
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const x = Math.round((canvasSize - width) / 2 + offsetX);
  const y = Math.round((canvasSize - height) / 2 + offsetY);

  context.imageSmoothingEnabled = false;
  context.drawImage(image, x, y, width, height);

  return await canvasToBlob(canvas);
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function loadImage(src: string): Promise<HTMLImageElement> {
  return await new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load image: ${src}`));
    image.src = src;
  });
}

export async function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return await new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Could not export canvas."));
        return;
      }

      resolve(blob);
    }, "image/png");
  });
}

import { canvasToBlob } from "@/lib/imageNormalize";

export type BackgroundRemovalMode = "none" | "chroma" | "corner";

export type VideoFrameExtractionOptions = {
  frameCount: number;
  canvasSize: number;
  startTime: number;
  endTime?: number;
  backgroundMode: BackgroundRemovalMode;
  chromaColor: string;
  tolerance: number;
  sampleStride?: number;
};

function hexToRgb(hex: string) {
  const clean = hex.replace("#", "");
  const value = Number.parseInt(clean.length === 3 ? clean.split("").map((char) => char + char).join("") : clean, 16);

  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255
  };
}

function applyBackgroundRemoval(context: CanvasRenderingContext2D, width: number, height: number, mode: BackgroundRemovalMode, chromaColor: string, tolerance: number) {
  if (mode === "none") return;

  const imageData = context.getImageData(0, 0, width, height);
  const data = imageData.data;
  const sampledColor = mode === "corner"
    ? { r: data[0], g: data[1], b: data[2] }
    : hexToRgb(chromaColor);
  const threshold = Math.max(0, tolerance);
  const softEdge = Math.max(10, threshold * 0.35);

  for (let index = 0; index < data.length; index += 4) {
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    const distance = Math.hypot(red - sampledColor.r, green - sampledColor.g, blue - sampledColor.b);

    if (distance <= threshold) {
      data[index + 3] = 0;
    } else if (distance <= threshold + softEdge) {
      const alphaScale = (distance - threshold) / softEdge;
      data[index + 3] = Math.round(data[index + 3] * alphaScale);
    }
  }

  context.putImageData(imageData, 0, 0);
}

function seekVideo(video: HTMLVideoElement, time: number) {
  return new Promise<void>((resolve, reject) => {
    const targetTime = Math.min(Math.max(0, time), video.duration || time);
    const canUseCurrentFrame = video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && Math.abs(video.currentTime - targetTime) < 0.005;

    if (canUseCurrentFrame) {
      waitForVideoFrame(video, targetTime).then(resolve).catch(reject);
      return;
    }

    const cleanup = () => {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };
    const onSeeked = () => {
      cleanup();
      waitForVideoFrame(video, targetTime).then(resolve).catch(reject);
    };
    const onError = () => {
      cleanup();
      reject(new Error("Could not seek video."));
    };

    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);
    video.currentTime = targetTime;
  });
}

function waitForVideoFrame(video: HTMLVideoElement, targetTime: number) {
  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    window.setTimeout(finish, 350);

    if ("requestVideoFrameCallback" in video) {
      const waitForPresentedFrame = (_now: number, metadata: VideoFrameCallbackMetadata) => {
        if (Math.abs(metadata.mediaTime - targetTime) < 0.04 || Math.abs(video.currentTime - targetTime) < 0.04) {
          finish();
          return;
        }
        video.requestVideoFrameCallback(waitForPresentedFrame);
      };
      video.requestVideoFrameCallback(waitForPresentedFrame);
      return;
    }

    window.setTimeout(finish, 80);
  });
}

function loadVideo(file: File) {
  const sourceUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  video.src = sourceUrl;

  const loaded = new Promise<HTMLVideoElement>((resolve, reject) => {
    video.onloadeddata = () => resolve(video);
    video.onerror = () => reject(new Error("Could not load video file."));
  });

  return { sourceUrl, video, loaded };
}

export async function extractNormalizedVideoFrames(file: File, options: VideoFrameExtractionOptions): Promise<Blob[]> {
  const { sourceUrl, video, loaded } = loadVideo(file);

  try {
    await loaded;
    const duration = video.duration || 0;
    const start = Math.min(Math.max(0, options.startTime), duration);
    const end = Math.min(Math.max(start, options.endTime ?? duration), duration);
    const frameCount = Math.max(1, options.frameCount);
    const canvas = document.createElement("canvas");
    canvas.width = options.canvasSize;
    canvas.height = options.canvasSize;
    const context = canvas.getContext("2d", { willReadFrequently: true });

    if (!context) {
      throw new Error("Could not create a video frame canvas.");
    }

    const frames: Blob[] = [];
    const span = Math.max(0, end - start);
    const frameStep = frameCount === 1 ? 0 : span / frameCount;
    const sampleStride = Math.max(1, Math.floor(options.sampleStride ?? 1));

    for (let index = 0; index < frameCount; index += 1) {
      if (index % sampleStride !== 0) continue;

      const sampleTime = Math.min(end, start + frameStep * index);
      await seekVideo(video, sampleTime);
      context.clearRect(0, 0, options.canvasSize, options.canvasSize);

      const scale = Math.min(options.canvasSize / video.videoWidth, options.canvasSize / video.videoHeight);
      const width = Math.max(1, Math.round(video.videoWidth * scale));
      const height = Math.max(1, Math.round(video.videoHeight * scale));
      const x = Math.round((options.canvasSize - width) / 2);
      const y = Math.round((options.canvasSize - height) / 2);

      context.imageSmoothingEnabled = false;
      context.drawImage(video, x, y, width, height);
      applyBackgroundRemoval(context, options.canvasSize, options.canvasSize, options.backgroundMode, options.chromaColor, options.tolerance);
      frames.push(await canvasToBlob(canvas));
    }

    return frames;
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

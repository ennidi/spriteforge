import { blobToDataUrl, normalizeImageUrl } from "@/lib/imageNormalize";
import type { AnimationGeneratorProvider, GeneratedFrame } from "@/types";

export class MockAnimationProvider implements AnimationGeneratorProvider {
  async generateAnimation(input: {
    characterImageUrl: string;
    animationType: string;
    direction: string;
    frameCount: number;
    style: string;
    canvasSize: number;
    prompt?: string;
  }): Promise<GeneratedFrame[]> {
    const frames: GeneratedFrame[] = [];

    for (let index = 0; index < input.frameCount; index += 1) {
      const offset = Math.sin(index / Math.max(1, input.frameCount - 1) * Math.PI * 2) * Math.max(2, input.canvasSize * 0.04);
      const blob = await normalizeImageUrl(input.characterImageUrl, input.canvasSize, offset, 0);
      frames.push({
        blob,
        imageUrl: await blobToDataUrl(blob),
        frameIndex: index
      });
    }

    return frames;
  }
}

export const animationProviders = {
  mock: new MockAnimationProvider()
};

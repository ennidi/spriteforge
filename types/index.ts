export type CanvasSize = 64 | 128 | 256 | 512;

export type Project = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  canvas_size: CanvasSize;
  style: string | null;
  created_at: string;
  updated_at: string;
};

export type Character = {
  id: string;
  project_id: string;
  name: string;
  original_image_url: string | null;
  normalized_image_url: string | null;
  created_at: string;
};

export type Animation = {
  id: string;
  project_id: string;
  character_id: string | null;
  name: string;
  direction: string;
  fps: number;
  loop: boolean;
  loop_start: number;
  loop_end: number | null;
  created_at: string;
  updated_at: string;
};

export type AnimationFrame = {
  id: string;
  animation_id: string;
  frame_index: number;
  image_url: string;
  width: number;
  height: number;
  pivot_x: number;
  pivot_y: number;
  created_at: string;
};

export type FrameInput = {
  imageUrl: string;
  pivotX: number;
  pivotY: number;
};

export type AnimationExportInput = {
  name: string;
  direction: string;
  fps: number;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  frames: FrameInput[];
};

export type SpriteAtlas = {
  image: string;
  frameWidth: number;
  frameHeight: number;
  animations: Record<
    string,
    {
      fps: number;
      loop: boolean;
      loopStart: number;
      loopEnd: number;
      frames: Array<{
        x: number;
        y: number;
        w: number;
        h: number;
        pivotX: number;
        pivotY: number;
      }>;
    }
  >;
};

export type ExportSettings = {
  includeSpritesheet: boolean;
  includeAtlas: boolean;
  includePresetManifest: boolean;
  includeFrames: boolean;
  includeProjectJson: boolean;
  imageName: string;
  preset: "generic" | "godot4" | "unity";
};

export type GeneratedFrame = {
  blob: Blob;
  imageUrl: string;
  frameIndex: number;
};

export interface AnimationGeneratorProvider {
  generateAnimation(input: {
    characterImageUrl: string;
    animationType: string;
    direction: string;
    frameCount: number;
    style: string;
    canvasSize: number;
    prompt?: string;
  }): Promise<GeneratedFrame[]>;
}

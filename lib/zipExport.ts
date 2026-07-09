import JSZip from "jszip";
import { generateAtlas } from "@/lib/atlas";
import { generateSpritesheet } from "@/lib/spritesheet";
import type { AnimationExportInput, Character, ExportSettings, Project } from "@/types";

type ExportZipAnimation = AnimationExportInput & {
  characterId?: string | null;
  characterName?: string | null;
  characterSlug?: string;
};

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "spriteforge";
}

function animationFolderName(animation: AnimationExportInput) {
  return `${animation.name}_${animation.direction}`.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "animation";
}

function characterPackJson(characterPack?: Pick<Character, "id" | "name" | "original_image_url" | "normalized_image_url"> | null) {
  return characterPack ? {
    id: characterPack.id,
    name: characterPack.name,
    originalImageUrl: characterPack.original_image_url,
    normalizedImageUrl: characterPack.normalized_image_url
  } : null;
}

async function addFramesFolder(zip: JSZip, animations: AnimationExportInput[], root = "frames") {
  const framesFolder = zip.folder(root);
  const tasks = animations.flatMap((animation) => {
    const animationFolder = framesFolder?.folder(animationFolderName(animation));
    return animation.frames.map((frame, index) => ({ animation, animationFolder, frame, index }));
  });
  const concurrency = 12;

  for (let start = 0; start < tasks.length; start += concurrency) {
    const batch = tasks.slice(start, start + concurrency);
    await Promise.all(batch.map(async ({ animation, animationFolder, frame, index }) => {
      const response = await fetch(frame.imageUrl);
      if (!response.ok) {
        throw new Error(`Could not fetch frame ${animation.name}_${animation.direction} #${index}.`);
      }
      animationFolder?.file(`${String(index).padStart(3, "0")}.png`, await response.blob());
    }));
  }
}

function presetManifest(input: {
  project: Project;
  characterPack?: Pick<Character, "id" | "name" | "original_image_url" | "normalized_image_url"> | null;
  animations: AnimationExportInput[];
  frameSize: number;
  settings: ExportSettings;
  imageName: string;
}) {
  return {
    preset: input.settings.preset,
    project: input.project,
    characterPack: characterPackJson(input.characterPack),
    spritesheet: input.imageName,
    frameSize: input.frameSize,
    animations: input.animations.map((animation) => ({
      key: animationFolderName(animation),
      name: animation.name,
      direction: animation.direction,
      fps: animation.fps,
      loop: animation.loop,
      loopStart: animation.loopStart,
      loopEnd: animation.loopEnd,
      frameCount: animation.frames.length,
      frames: animation.frames.map((frame, index) => ({
        index,
        fileName: `${animationFolderName(animation)}_${String(index).padStart(3, "0")}.png`,
        pivotX: frame.pivotX,
        pivotY: frame.pivotY
      }))
    }))
  };
}

export async function buildExportZip(input: {
  project: Project;
  characterPack?: Pick<Character, "id" | "name" | "original_image_url" | "normalized_image_url"> | null;
  animations: ExportZipAnimation[];
  frameSize: number;
  settings: ExportSettings;
  projectBundle?: boolean;
  onProgress?: (message: string) => void;
}): Promise<Blob> {
  const zip = new JSZip();
  const imageName = input.settings.imageName || "spritesheet.png";
  const isProjectBundle = Boolean(input.projectBundle);

  if (isProjectBundle) {
    const groups = new Map<string, { name: string; slug: string; animations: ExportZipAnimation[] }>();
    for (const animation of input.animations) {
      const name = animation.characterName ?? "Unassigned";
      const groupSlug = animation.characterSlug ?? slug(name);
      const key = animation.characterId ?? "unassigned";
      const existing = groups.get(key) ?? { name, slug: groupSlug, animations: [] };
      existing.animations.push(animation);
      groups.set(key, existing);
    }

    const charactersFolder = zip.folder("characters");
    const bundleCharacters = [];
    const groupList = [...groups.values()];
    for (const [groupIndex, group] of groupList.entries()) {
      const folder = charactersFolder?.folder(group.slug);
      if (!folder || group.animations.length === 0) continue;
      const characterImageName = imageName;
      input.onProgress?.(`Packing ${group.name} (${groupIndex + 1} of ${groupList.length})...`);

      if (input.settings.includeSpritesheet) {
        input.onProgress?.(`Building ${group.name} spritesheet...`);
        folder.file(characterImageName, await generateSpritesheet(group.animations, input.frameSize));
      }

      if (input.settings.includeAtlas) {
        input.onProgress?.(`Writing ${group.name} atlas...`);
        folder.file("atlas.json", JSON.stringify(generateAtlas(group.animations, input.frameSize, characterImageName), null, 2));
      }

      if (input.settings.includePresetManifest) {
        folder.file(`${input.settings.preset}-manifest.json`, JSON.stringify(presetManifest({
          project: input.project,
          animations: group.animations,
          frameSize: input.frameSize,
          settings: input.settings,
          imageName: characterImageName
        }), null, 2));
      }

      if (input.settings.includeFrames) {
        input.onProgress?.(`Adding ${group.name} individual frames...`);
        await addFramesFolder(folder, group.animations);
      }

      bundleCharacters.push({
        name: group.name,
        folder: `characters/${group.slug}`,
        animationCount: group.animations.length,
        frameCount: group.animations.reduce((sum, animation) => sum + animation.frames.length, 0),
        spritesheet: input.settings.includeSpritesheet ? `characters/${group.slug}/${characterImageName}` : null,
        atlas: input.settings.includeAtlas ? `characters/${group.slug}/atlas.json` : null,
        manifest: input.settings.includePresetManifest ? `characters/${group.slug}/${input.settings.preset}-manifest.json` : null
      });
    }

    input.onProgress?.("Finalizing project ZIP...");
    if (input.settings.includeProjectJson) {
      zip.file("project.json", JSON.stringify({
        project: input.project,
        exportType: "project-character-bundle",
        frameSize: input.frameSize,
        preset: input.settings.preset,
        characters: bundleCharacters
      }, null, 2));
    }

    return await zip.generateAsync({ type: "blob" });
  }

  if (input.settings.includeSpritesheet) {
    input.onProgress?.("Building spritesheet...");
    const spritesheet = await generateSpritesheet(input.animations, input.frameSize);
    zip.file(imageName, spritesheet);
  }

  if (input.settings.includeAtlas) {
    input.onProgress?.("Writing atlas...");
    zip.file("atlas.json", JSON.stringify(generateAtlas(input.animations, input.frameSize, imageName), null, 2));
  }

  if (input.settings.includePresetManifest) {
    zip.file(
      `${input.settings.preset}-manifest.json`,
      JSON.stringify(presetManifest({ ...input, imageName }), null, 2)
    );
  }

  if (input.settings.includeFrames) {
    input.onProgress?.("Adding individual frames...");
    await addFramesFolder(zip, input.animations);
  }

  if (input.settings.includeProjectJson) {
    zip.file(
      "project.json",
      JSON.stringify(
        {
          project: input.project,
          characterPack: characterPackJson(input.characterPack),
          animations: input.animations
        },
        null,
        2
      )
    );
  }

  input.onProgress?.("Finalizing ZIP...");
  return await zip.generateAsync({ type: "blob" });
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

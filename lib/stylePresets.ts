export type AssetStylePreset = {
  id: string;
  label: string;
  prompt: string;
};

export const assetStylePresets: AssetStylePreset[] = [
  {
    id: "arcade-fighter",
    label: "Arcade Fighter",
    prompt: "bold 2D arcade fighting game character art, athletic stance, crisp inked silhouette, dramatic cel shading, saturated costume colors"
  },
  {
    id: "mascot-platformer",
    label: "Mascot Platformer",
    prompt: "bright whimsical mascot platformer game art, chunky readable shapes, friendly proportions, clean bold colors, toy-like charm"
  },
  {
    id: "anime-cel",
    label: "Anime Cel",
    prompt: "expressive anime cel animation character art, clean linework, simple shaded color blocks, readable silhouette, polished production model sheet feel"
  },
  {
    id: "gothic-storybook",
    label: "Gothic Storybook",
    prompt: "quirky gothic storybook character art, elongated expressive shapes, handmade stop-motion mood, pale highlights, spooky but charming"
  },
  {
    id: "elemental-martial-fantasy",
    label: "Elemental Martial Fantasy",
    prompt: "elemental martial fantasy animation character art, clean heroic silhouette, flowing cloth shapes, hand-painted cel background sensibility, expressive pose"
  },
  {
    id: "cozy-rpg",
    label: "Cozy RPG",
    prompt: "cozy fantasy RPG character art, soft readable forms, warm colors, charming adventure-game proportions, clean outfit details"
  }
];

export function getAssetStylePreset(id: string) {
  return assetStylePresets.find((preset) => preset.id === id) ?? assetStylePresets[0];
}

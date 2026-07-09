import type { Animation } from "@/types";

export function characterStorageRoot(projectId: string, characterId?: string | null) {
  return characterId ? `projects/${projectId}/characters/${characterId}` : `projects/${projectId}/characters/unassigned`;
}

export function animationStorageRoot(animation: Animation) {
  return `${characterStorageRoot(animation.project_id, animation.character_id)}/animations/${animation.id}`;
}

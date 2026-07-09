"use client";

import { useMemo, useState } from "react";
import { Archive, Car, Hammer, Package, Sofa } from "lucide-react";
import { AnimationEditor, type AnimationWithFrames } from "@/components/AnimationEditor";
import { SpritesheetImporter } from "@/components/SpritesheetImporter";
import type { CanvasSize, Character, Project } from "@/types";

type AssetCategory = {
  id: "weapons" | "furniture" | "props" | "vehicles";
  label: string;
  hint: string;
  icon: typeof Hammer;
  matches: string[];
};

const assetCategories: AssetCategory[] = [
  { id: "weapons", label: "Weapons", hint: "weapon_sword_idle, blade_slash, bow_fire", icon: Hammer, matches: ["weapon", "weapons", "sword", "blade", "gun", "bow", "staff"] },
  { id: "furniture", label: "Furniture", hint: "furniture_chair_idle, table_break", icon: Sofa, matches: ["furniture", "chair", "table", "desk", "bed", "sofa"] },
  { id: "props", label: "Props", hint: "prop_crate_idle, coin_spin, key_float", icon: Package, matches: ["prop", "props", "crate", "barrel", "coin", "key", "pickup"] },
  { id: "vehicles", label: "Vehicles", hint: "vehicle_car_idle, bike_roll", icon: Car, matches: ["vehicle", "vehicles", "car", "truck", "bike", "ship"] }
];

function categorizeAsset(animation: AnimationWithFrames) {
  const key = `${animation.name}_${animation.direction}`.toLowerCase();
  return assetCategories.find((category) => category.matches.some((match) => key.includes(match)))?.id ?? "props";
}

export function AssetLibrary({
  project,
  characters,
  animations,
  onChanged,
  onBeforeChange
}: {
  project: Project;
  characters: Character[];
  animations: AnimationWithFrames[];
  onChanged: () => void | Promise<void>;
  onBeforeChange?: (label: string) => void;
}) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<AssetCategory["id"]>("props");
  const assetAnimations = useMemo(() => animations.filter((animation) => !animation.character_id), [animations]);
  const grouped = useMemo(() => {
    return assetCategories.map((category) => ({
      ...category,
      animations: assetAnimations.filter((animation) => categorizeAsset(animation) === category.id)
    }));
  }, [assetAnimations]);
  const selectedCategory = assetCategories.find((category) => category.id === selectedCategoryId) ?? assetCategories[2];

  return (
    <section className="space-y-5">
      <div className="panel p-5">
        <div className="flex items-center gap-2">
          <Archive className="h-5 w-5 text-forge-cyan" />
          <div>
            <p className="label">Assets</p>
            <h2 className="mt-1 text-xl font-bold">Non-character asset library</h2>
          </div>
        </div>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-forge-muted">
          Weapons, furniture, props, and vehicles live here. For now, SpriteForge sorts asset animation folders by their names.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {grouped.map((category) => {
          const Icon = category.icon;
          const active = category.id === selectedCategoryId;
          return (
            <button
              key={category.id}
              className={active ? "panel border-forge-cyan p-4 text-left shadow-[0_0_22px_rgba(45,247,212,0.14)]" : "panel p-4 text-left hover:border-forge-cyan/60"}
              onClick={() => setSelectedCategoryId(category.id)}
            >
              <div className="flex items-center justify-between gap-3">
                <Icon className="h-5 w-5 text-forge-cyan" />
                <span className="rounded bg-[#0b0816] px-2 py-1 text-xs text-forge-muted">{category.animations.length}</span>
              </div>
              <h3 className="mt-3 text-lg font-bold">{category.label}</h3>
              <p className="mt-2 text-xs leading-5 text-forge-muted">{category.hint}</p>
            </button>
          );
        })}
      </div>

      <div className="panel p-5">
        <p className="label">{selectedCategory.label}</p>
        <h3 className="mt-1 text-lg font-bold">Folders in this category</h3>
        {grouped.find((category) => category.id === selectedCategory.id)?.animations.length ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {grouped.find((category) => category.id === selectedCategory.id)?.animations.map((animation) => (
              <span key={animation.id} className="rounded border border-forge-line bg-[#0b0816] px-3 py-2 text-sm text-forge-muted">
                {animation.name}_{animation.direction} · {animation.frames.length} frames
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-forge-muted">No {selectedCategory.label.toLowerCase()} folders yet.</p>
        )}
      </div>

      <SpritesheetImporter
        projectId={project.id}
        characterId={null}
        canvasSize={project.canvas_size}
        animations={animations}
        onChanged={onChanged}
        onBeforeChange={onBeforeChange}
        title={`Import ${selectedCategory.label.toLowerCase()} spritesheet`}
      />

      <AnimationEditor
        projectId={project.id}
        canvasSize={project.canvas_size}
        character={null}
        characters={characters}
        animations={animations}
        projectStyle={project.style}
        onChanged={onChanged}
        onBeforeChange={onBeforeChange}
        selectedCharacterId="unassigned"
        lockSelectedCharacter
        headingLabel="Asset animation folders"
        headingHint={`Tip: name folders with category words like ${selectedCategory.hint}.`}
      />
    </section>
  );
}

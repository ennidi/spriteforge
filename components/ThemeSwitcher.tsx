"use client";

import { useEffect, useState } from "react";

const themes = [
  { id: "arcade", label: "Neon Arcade" },
  { id: "dungeon", label: "Dungeon Cart" },
  { id: "terminal", label: "CRT Terminal" },
  { id: "cabinet", label: "Candy Cabinet" },
  { id: "blueprint", label: "Mono Blueprint" },
  { id: "space", label: "Deep Space" }
];

const storageKey = "spriteforge-theme";

export function ThemeSwitcher() {
  const [theme, setTheme] = useState("arcade");

  useEffect(() => {
    const savedTheme = window.localStorage.getItem(storageKey) ?? "arcade";
    setTheme(savedTheme);
    document.body.dataset.theme = savedTheme;
  }, []);

  function updateTheme(nextTheme: string) {
    setTheme(nextTheme);
    document.body.dataset.theme = nextTheme;
    window.localStorage.setItem(storageKey, nextTheme);
  }

  return (
    <label className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-forge-muted">
      Theme
      <select className="field w-40 py-2" value={theme} onChange={(event) => updateTheme(event.target.value)}>
        {themes.map((item) => (
          <option key={item.id} value={item.id}>{item.label}</option>
        ))}
      </select>
    </label>
  );
}

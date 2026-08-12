"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { loadImage } from "@/lib/imageNormalize";
import type { AnimationWithFrames } from "@/components/AnimationEditor";
import type { CanvasSize, Character } from "@/types";

const sharedImageCache = new Map<string, Promise<HTMLImageElement>>();
const maxSharedImages = 600;

function loadSharedImage(src: string) {
  const cached = sharedImageCache.get(src);
  if (cached) return cached;

  if (sharedImageCache.size >= maxSharedImages) {
    const oldestKey = sharedImageCache.keys().next().value as string | undefined;
    if (oldestKey) sharedImageCache.delete(oldestKey);
  }

  const promise = loadImage(src).catch((error) => {
    sharedImageCache.delete(src);
    throw error;
  });
  sharedImageCache.set(src, promise);
  return promise;
}

export function AnimationPlaybackCanvas({
  animation,
  canvasSize,
  playing = true,
  checkerboard = true,
  solid = "#17202d",
  showPivot = false,
  onionSkin = false,
  onionOpacity = 0.28,
  className = "",
  frameless = false,
  pauseWhenOffscreen = false,
  onFrameChange
}: {
  animation: AnimationWithFrames;
  canvasSize: CanvasSize;
  playing?: boolean;
  checkerboard?: boolean;
  solid?: string;
  showPivot?: boolean;
  onionSkin?: boolean;
  onionOpacity?: number;
  className?: string;
  frameless?: boolean;
  pauseWhenOffscreen?: boolean;
  onFrameChange?: (frameIndex: number) => void;
}) {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bufferRef = useRef<HTMLCanvasElement | null>(null);
  const drawRequestRef = useRef(0);
  const frames = useMemo(() => animation.frames ?? [], [animation.frames]);
  const [frameIndex, setFrameIndex] = useState(0);
  const [inViewport, setInViewport] = useState(!pauseWhenOffscreen);
  const safeFrameIndex = Math.min(frameIndex, Math.max(0, frames.length - 1));
  const activeFrame = frames[safeFrameIndex];
  const previousFrame = frames.length > 1 ? frames[Math.max(0, safeFrameIndex - 1)] : null;
  const nextFrame = frames.length > 1 ? frames[Math.min(frames.length - 1, safeFrameIndex + 1)] : null;
  const [drawError, setDrawError] = useState("");

  useEffect(() => {
    setFrameIndex(0);
  }, [animation.id]);

  useEffect(() => {
    onFrameChange?.(safeFrameIndex);
  }, [onFrameChange, safeFrameIndex]);

  useEffect(() => {
    if (!pauseWhenOffscreen) {
      setInViewport(true);
      return;
    }

    const shell = shellRef.current;
    if (!shell || typeof IntersectionObserver === "undefined") {
      setInViewport(true);
      return;
    }

    const observer = new IntersectionObserver(([entry]) => {
      setInViewport(entry.isIntersecting);
    }, { rootMargin: "120px", threshold: 0.01 });
    observer.observe(shell);
    return () => observer.disconnect();
  }, [pauseWhenOffscreen]);

  const shouldPlay = playing && (!pauseWhenOffscreen || inViewport);

  useEffect(() => {
    if (!shouldPlay || frames.length <= 1) return;

    const timer = window.setInterval(() => {
      setFrameIndex((current) => {
        const lastFrame = frames.length - 1;
        const loopStart = Math.min(Math.max(0, animation.loop_start ?? 0), lastFrame);
        const rawLoopEnd = animation.loop_end ?? lastFrame;
        const loopEnd = rawLoopEnd <= loopStart && frames.length > 1
          ? lastFrame
          : Math.min(Math.max(loopStart, rawLoopEnd), lastFrame);
        if (!animation.loop && current >= frames.length - 1) return current;
        if (animation.loop && current >= loopEnd) return loopStart;
        return Math.min(frames.length - 1, current + 1);
      });
    }, 1000 / Math.max(1, animation.fps));

    return () => window.clearInterval(timer);
  }, [animation.fps, animation.loop, animation.loop_end, animation.loop_start, frames.length, shouldPlay]);

  function loadCachedImage(src: string) {
    return loadSharedImage(src);
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeFrame) return;

    const context = canvas.getContext("2d");
    if (!context) return;

    canvas.width = canvasSize;
    canvas.height = canvasSize;
    context.imageSmoothingEnabled = false;
    setDrawError("");
    const requestId = drawRequestRef.current + 1;
    drawRequestRef.current = requestId;

    Promise.all([
      onionSkin && previousFrame && previousFrame.id !== activeFrame.id ? loadCachedImage(previousFrame.image_url) : Promise.resolve(null),
      loadCachedImage(activeFrame.image_url),
      onionSkin && nextFrame && nextFrame.id !== activeFrame.id ? loadCachedImage(nextFrame.image_url) : Promise.resolve(null)
    ]).then(([previousImage, image, nextImage]) => {
      if (requestId !== drawRequestRef.current) return;
      const buffer = bufferRef.current ?? document.createElement("canvas");
      bufferRef.current = buffer;
      buffer.width = canvasSize;
      buffer.height = canvasSize;
      const bufferContext = buffer.getContext("2d");
      if (!bufferContext) throw new Error("Could not create preview buffer.");

      bufferContext.imageSmoothingEnabled = false;
      bufferContext.clearRect(0, 0, canvasSize, canvasSize);
      if (previousImage) {
        bufferContext.globalAlpha = onionOpacity;
        bufferContext.drawImage(previousImage, 0, 0, canvasSize, canvasSize);
      }
      if (nextImage) {
        bufferContext.globalAlpha = onionOpacity;
        bufferContext.drawImage(nextImage, 0, 0, canvasSize, canvasSize);
      }
      bufferContext.globalAlpha = 1;
      bufferContext.drawImage(image, 0, 0, canvasSize, canvasSize);
      if (showPivot) {
        bufferContext.fillStyle = "#2df7d4";
        bufferContext.shadowColor = "#2df7d4";
        bufferContext.shadowBlur = 8;
        bufferContext.beginPath();
        bufferContext.arc(activeFrame.pivot_x, activeFrame.pivot_y, Math.max(2, canvasSize * 0.025), 0, Math.PI * 2);
        bufferContext.fill();
        bufferContext.shadowBlur = 0;
      }
      context.clearRect(0, 0, canvasSize, canvasSize);
      context.drawImage(buffer, 0, 0);
    }).catch((caught) => {
      if (requestId !== drawRequestRef.current) return;
      setDrawError(caught instanceof Error ? caught.message : "Could not draw this frame.");
    });
  }, [activeFrame, canvasSize, nextFrame, onionOpacity, onionSkin, previousFrame, showPivot]);

  const shellClassName = frameless
    ? `grid aspect-square place-items-center ${className}`
    : checkerboard
      ? `checkerboard grid aspect-square place-items-center rounded-md border border-forge-line ${className}`
      : `grid aspect-square place-items-center rounded-md border border-forge-line ${className}`;

  return (
    <div
      ref={shellRef}
      className={shellClassName}
      data-playback-state={shouldPlay ? "playing" : "paused"}
      style={!checkerboard ? { backgroundColor: solid } : undefined}
    >
      {frames.length > 0 ? (
        <canvas ref={canvasRef} className="h-full w-full max-w-full [image-rendering:pixelated]" />
      ) : (
        <p className="px-4 text-center text-sm text-forge-muted">This animation has no frames yet.</p>
      )}
      {drawError && <p className="px-3 pb-3 text-center text-xs text-red-300">{drawError}</p>}
    </div>
  );
}

function CharacterAnimationCard({
  title,
  animations,
  canvasSize,
  playing,
  checkerboard,
  solid,
  showPivot,
  onionSkin,
  onionOpacity
}: {
  title: string;
  animations: AnimationWithFrames[];
  canvasSize: CanvasSize;
  playing: boolean;
  checkerboard: boolean;
  solid: string;
  showPivot: boolean;
  onionSkin: boolean;
  onionOpacity: number;
}) {
  const playableAnimations = useMemo(() => animations.filter((animation) => animation.frames.length > 0), [animations]);
  const firstAnimation = playableAnimations[0];
  const [selectedId, setSelectedId] = useState(firstAnimation?.id ?? "");
  const selected = useMemo(
    () => playableAnimations.find((animation) => animation.id === selectedId) ?? firstAnimation,
    [firstAnimation, playableAnimations, selectedId]
  );

  useEffect(() => {
    if (!selectedId && firstAnimation?.id) {
      setSelectedId(firstAnimation.id);
      return;
    }

    if (selectedId && !playableAnimations.some((animation) => animation.id === selectedId) && firstAnimation?.id) {
      setSelectedId(firstAnimation.id);
    }
  }, [firstAnimation, playableAnimations, selectedId]);

  return (
    <div className="panel overflow-hidden p-3">
      {selected ? (
        <AnimationPlaybackCanvas
          animation={selected}
          canvasSize={canvasSize}
          playing={playing}
          checkerboard={checkerboard}
          solid={solid}
          showPivot={showPivot}
          onionSkin={onionSkin}
          onionOpacity={onionOpacity}
          pauseWhenOffscreen
          className="bg-[#0b1018]"
        />
      ) : (
        <div className="checkerboard grid aspect-square place-items-center rounded-md border border-forge-line bg-[#0b1018]">
          <p className="px-4 text-center text-sm text-forge-muted">No frames yet.</p>
        </div>
      )}
      <div className="mt-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold">{title}</h3>
          <p className="mt-1 text-sm text-forge-muted">
            {playableAnimations.length} animation{playableAnimations.length === 1 ? "" : "s"}
          </p>
        </div>
        {selected && <span className="rounded bg-[#0b0816] px-2 py-1 text-xs font-semibold text-forge-cyan">{selected.fps} fps</span>}
      </div>
      <select
        className="field mt-3"
        value={selected?.id ?? ""}
        onChange={(event) => setSelectedId(event.target.value)}
        disabled={playableAnimations.length === 0}
      >
        {playableAnimations.map((animation) => (
          <option value={animation.id} key={animation.id}>{animation.name}_{animation.direction} ({animation.frames.length})</option>
        ))}
      </select>
    </div>
  );
}

export function SpritePreview({
  animations,
  canvasSize,
  characters,
  selectedCharacterId
}: {
  animations: AnimationWithFrames[];
  canvasSize: CanvasSize;
  characters: Character[];
  selectedCharacterId?: string;
}) {
  const [playing, setPlaying] = useState(true);
  const [checkerboard, setCheckerboard] = useState(true);
  const [solid, setSolid] = useState("#17202d");
  const [showPivot, setShowPivot] = useState(false);
  const [onionSkin, setOnionSkin] = useState(false);
  const [onionOpacity, setOnionOpacity] = useState(0.28);

  const characterCards = useMemo(() => {
    const cards = characters
      .filter((character) => !selectedCharacterId || selectedCharacterId === "all" || selectedCharacterId === character.id)
      .map((character) => ({
        id: character.id,
        title: character.name,
        animations: animations.filter((animation) => animation.character_id === character.id)
      }))
      .filter((card) => card.animations.some((animation) => animation.frames.length > 0));

    const unassignedAnimations = animations.filter((animation) => !animation.character_id);
    if ((!selectedCharacterId || selectedCharacterId === "all" || selectedCharacterId === "unassigned") && unassignedAnimations.some((animation) => animation.frames.length > 0)) {
      cards.push({
        id: "unassigned",
        title: "Unassigned",
        animations: unassignedAnimations
      });
    }

    return cards;
  }, [animations, characters, selectedCharacterId]);

  const totalPlayableAnimations = useMemo(
    () => characterCards.reduce((sum, card) => sum + card.animations.filter((animation) => animation.frames.length > 0).length, 0),
    [characterCards]
  );

  if (characterCards.length === 0) {
    return (
      <section className="panel p-6 text-sm text-forge-muted">
        Create an animation with frames to preview playback.
      </section>
    );
  }

  return (
    <section className="space-y-5">
      <aside className="panel grid gap-4 p-5 md:grid-cols-[1fr_auto_auto_auto] md:items-center">
        <div>
          <p className="label">Preview</p>
          <h2 className="mt-1 text-xl font-bold">Character animation board</h2>
          <p className="mt-1 text-sm text-forge-muted">
            {characterCards.length} character card{characterCards.length === 1 ? "" : "s"}, {totalPlayableAnimations} selectable animation{totalPlayableAnimations === 1 ? "" : "s"}
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => setPlaying((value) => !value)}>
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {playing ? "Pause" : "Play"}
        </button>
        <label className="flex items-center justify-between gap-3 rounded-md border border-forge-line bg-[#0b1018] px-3 py-2 text-sm">
          Checkerboard
          <input type="checkbox" checked={checkerboard} onChange={(event) => setCheckerboard(event.target.checked)} />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-md border border-forge-line bg-[#0b1018] px-3 py-2 text-sm">
          Show pivot
          <input type="checkbox" checked={showPivot} onChange={(event) => setShowPivot(event.target.checked)} />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-md border border-forge-line bg-[#0b1018] px-3 py-2 text-sm">
          Onion skin
          <input type="checkbox" checked={onionSkin} onChange={(event) => setOnionSkin(event.target.checked)} />
        </label>
        <label className="space-y-2 block">
          <span className="label">Onion opacity {Math.round(onionOpacity * 100)}%</span>
          <input className="w-full accent-forge-cyan" type="range" min={0.05} max={0.75} step={0.05} value={onionOpacity} onChange={(event) => setOnionOpacity(Number(event.target.value))} disabled={!onionSkin} />
        </label>
        <label className="space-y-2 block">
          <span className="label">Solid background</span>
          <input className="h-10 w-full rounded-md border border-forge-line bg-[#0b1018]" type="color" value={solid} onChange={(event) => setSolid(event.target.value)} />
        </label>
      </aside>

      <section>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {characterCards.map((card) => (
            <CharacterAnimationCard
              key={card.id}
              title={card.title}
              animations={card.animations}
              canvasSize={canvasSize}
              playing={playing}
              checkerboard={checkerboard}
              solid={solid}
              showPivot={showPivot}
              onionSkin={onionSkin}
              onionOpacity={onionOpacity}
            />
          ))}
        </div>
      </section>
    </section>
  );
}

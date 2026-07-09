"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Film, Play, Save, Scissors, TimerReset, UploadCloud } from "lucide-react";
import { extractNormalizedVideoFrames } from "@/lib/videoFrames";
import { animationStorageRoot } from "@/lib/storagePaths";
import { requireSupabase } from "@/lib/supabase";
import type { Animation, AnimationFrame, CanvasSize } from "@/types";

type PendingFrame = {
  blob: Blob;
  url: string;
  selected: boolean;
};

export function VideoFrameImporter({
  animation,
  frames,
  canvasSize,
  onChanged
}: {
  animation: Animation;
  frames: AnimationFrame[];
  canvasSize: CanvasSize;
  onChanged: () => void | Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState("");
  const [duration, setDuration] = useState(0);
  const [frameCount, setFrameCount] = useState(72);
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState("");
  const [removeBackground, setRemoveBackground] = useState(true);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [pendingFrames, setPendingFrames] = useState<PendingFrame[]>([]);
  const [busy, setBusy] = useState(false);
  const [draggingVideo, setDraggingVideo] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const pendingFramesRef = useRef<PendingFrame[]>([]);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const selectedAllPendingCount = useMemo(
    () => pendingFrames.filter((frame) => frame.selected).length,
    [pendingFrames]
  );

  useEffect(() => {
    pendingFramesRef.current = pendingFrames;
  }, [pendingFrames]);

  useEffect(() => {
    return () => pendingFramesRef.current.forEach((frame) => URL.revokeObjectURL(frame.url));
  }, []);

  useEffect(() => {
    if (!file) {
      setFileUrl("");
      setDuration(0);
      return;
    }

    const nextUrl = URL.createObjectURL(file);
    setFileUrl(nextUrl);
    setStartTime(0);
    setEndTime("");
    return () => URL.revokeObjectURL(nextUrl);
  }, [file]);

  const resolvedEndTime = useMemo(() => {
    const parsed = endTime === "" ? duration : Number(endTime);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, duration || parsed) : duration;
  }, [duration, endTime]);

  const safeStartTime = Math.max(0, Math.min(startTime, Math.max(0, resolvedEndTime - 0.05)));
  const safeEndTime = Math.max(safeStartTime + 0.05, resolvedEndTime || safeStartTime + 0.05);
  const sampleStep = frameCount <= 1 ? 0 : (safeEndTime - safeStartTime) / frameCount;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !fileUrl || duration <= 0) return;

    const handleTimeUpdate = () => {
      if (video.currentTime < safeStartTime) {
        video.currentTime = safeStartTime;
      }
      if (video.currentTime >= safeEndTime) {
        video.currentTime = safeStartTime;
        void video.play().catch(() => undefined);
      }
    };

    video.addEventListener("timeupdate", handleTimeUpdate);
    return () => video.removeEventListener("timeupdate", handleTimeUpdate);
  }, [duration, fileUrl, safeEndTime, safeStartTime]);

  function replacePendingFrames(nextFrames: PendingFrame[]) {
    pendingFrames.forEach((frame) => URL.revokeObjectURL(frame.url));
    setPendingFrames(nextFrames);
    setTrimStart(0);
    setTrimEnd(Math.max(0, nextFrames.length - 1));
  }

  function chooseVideoFile(nextFile: File | null) {
    if (!nextFile) return;
    const lowerName = nextFile.name.toLowerCase();
    const supported = nextFile.type.startsWith("video/") || lowerName.endsWith(".mov") || lowerName.endsWith(".mp4") || lowerName.endsWith(".webm");
    if (!supported) {
      setError("Drop an MP4, WebM, or QuickTime video.");
      return;
    }
    setError("");
    setStatus("");
    setFile(nextFile);
  }

  function handleVideoDrop(event: React.DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    event.stopPropagation();
    setDraggingVideo(false);
    chooseVideoFile(event.dataTransfer.files?.[0] ?? null);
  }

  async function extractVideo(sampleStride = 1) {
    if (!file) return;
    setBusy(true);
    const expectedFrames = Math.ceil(frameCount / Math.max(1, sampleStride));
    setStatus(sampleStride > 1
      ? `Extracting every ${sampleStride}rd frame from ${frameCount} evenly spaced samples (${expectedFrames} frames)...`
      : `Extracting ${frameCount} loop-safe frames from ${safeStartTime.toFixed(2)}s to ${safeEndTime.toFixed(2)}s...`
    );
    setError("");

    try {
      const blobs = await extractNormalizedVideoFrames(file, {
        frameCount,
        canvasSize,
        startTime: safeStartTime,
        endTime: safeEndTime,
        backgroundMode: removeBackground ? "chroma" : "none",
        chromaColor: "#00ff00",
        tolerance: 180,
        sampleStride
      });

      replacePendingFrames(blobs.map((blob) => ({
        blob,
        url: URL.createObjectURL(blob),
        selected: true
      })));
      setStatus(sampleStride > 1
        ? `Extracted ${blobs.length} frames by keeping every ${sampleStride}rd sample across the selected video range.`
        : `Extracted ${blobs.length} frames. End frame is excluded so the saved loop does not duplicate the first pose.`
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not extract video frames.");
      setStatus("");
    } finally {
      setBusy(false);
    }
  }

  async function saveSelectedFrames() {
    const selectedFrames = pendingFrames.filter((frame) => frame.selected);
    if (selectedFrames.length === 0) return;

    setBusy(true);
    setError("");

    try {
      const client = requireSupabase();
      const rows = [];

      for (const [index, frame] of selectedFrames.entries()) {
        setStatus(`Uploading frame ${index + 1} of ${selectedFrames.length}...`);
        const frameIndex = frames.length + index;
        const path = `${animationStorageRoot(animation)}/video-${String(frameIndex).padStart(3, "0")}-${crypto.randomUUID()}.png`;
        const uploadResult = await client.storage.from("sprite-assets").upload(path, frame.blob, {
          contentType: "image/png",
          upsert: true
        });
        if (uploadResult.error) throw uploadResult.error;

        rows.push({
          animation_id: animation.id,
          frame_index: frameIndex,
          image_url: client.storage.from("sprite-assets").getPublicUrl(path).data.publicUrl,
          width: canvasSize,
          height: canvasSize,
          pivot_x: Math.round(canvasSize / 2),
          pivot_y: Math.round(canvasSize * 0.78)
        });
      }

      const { error: insertError } = await client.from("frames").insert(rows);
      if (insertError) throw insertError;
      const newLastIndex = frames.length + rows.length - 1;
      const shouldExpandLoop = rows.length > 0 && (animation.loop_end == null || animation.loop_end <= Math.max(0, frames.length - 1));
      if (shouldExpandLoop) {
        await client.from("animations").update({ loop_end: newLastIndex }).eq("id", animation.id);
      }
      setStatus("Refreshing animation...");
      setFile(null);
      replacePendingFrames([]);
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save selected frames.");
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  function togglePendingFrame(index: number) {
    setPendingFrames((current) => current.map((frame, frameIndex) => frameIndex === index ? { ...frame, selected: !frame.selected } : frame));
  }

  function selectVisibleFrames(selected: boolean) {
    setPendingFrames((current) => current.map((frame, index) => (
      index >= trimStart && index <= trimEnd ? { ...frame, selected } : frame
    )));
  }

  function selectOnlyTrimFrames() {
    setPendingFrames((current) => current.map((frame, index) => ({
      ...frame,
      selected: index >= trimStart && index <= trimEnd
    })));
  }

  function clampTrimStart(value: number) {
    const next = Math.max(0, Math.min(value, Math.max(0, pendingFrames.length - 1)));
    setTrimStart(next);
    setTrimEnd((current) => Math.max(next, current));
  }

  function clampTrimEnd(value: number) {
    const next = Math.max(0, Math.min(value, Math.max(0, pendingFrames.length - 1)));
    setTrimEnd(next);
    setTrimStart((current) => Math.min(current, next));
  }

  function resetVideoTrim() {
    setStartTime(0);
    setEndTime(duration ? String(Number(duration.toFixed(2))) : "");
  }

  function playTrimPreview() {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = 1;
    video.currentTime = safeStartTime;
    void video.play().catch(() => undefined);
  }

  return (
    <div className="mt-4 rounded-lg border border-forge-line bg-[#100c20]/85 p-4 shadow-[0_0_28px_rgba(45,247,212,0.08)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Film className="h-4 w-4 text-forge-cyan" />
            <h4 className="text-sm font-bold">Video frame import</h4>
          </div>
          <p className="mt-1 text-xs text-forge-muted">Drop in a loop clip, trim it, extract frames, then save the clean sequence.</p>
        </div>
        {pendingFrames.length > 0 && (
          <span className="rounded-full bg-[#18122f] px-3 py-1 text-xs text-forge-muted">
            {selectedAllPendingCount} selected / {pendingFrames.length} extracted
          </span>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_.6fr_.7fr_auto] lg:items-end">
        <label
          className={draggingVideo
            ? "group relative flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-forge-cyan bg-[#15102a] p-5 text-center transition"
            : "group relative flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-forge-line bg-[#0b0816]/80 p-5 text-center transition hover:border-forge-cyan hover:bg-[#15102a]"
          }
          onDragEnter={(event) => {
            event.preventDefault();
            setDraggingVideo(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
            setDraggingVideo(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            setDraggingVideo(false);
          }}
          onDrop={handleVideoDrop}
        >
          <UploadCloud className="mb-2 h-7 w-7 text-forge-cyan" />
          <span className="text-sm font-bold">{file ? file.name : draggingVideo ? "Drop video here" : "Choose or drop video"}</span>
          <span className="mt-1 text-xs text-forge-muted">MP4, WebM, or QuickTime</span>
          <input className="sr-only" type="file" accept="video/mp4,video/webm,video/quicktime" onChange={(event) => chooseVideoFile(event.target.files?.[0] ?? null)} />
        </label>
        <label>
          <span className="label">Frames</span>
          <input className="field mt-1" type="number" min={1} max={240} value={frameCount} onChange={(event) => setFrameCount(Number(event.target.value))} />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-lg border border-forge-line bg-[#0b0816] px-3 py-3 text-sm">
          <span className="font-bold">Remove background</span>
          <input className="h-5 w-5 accent-forge-cyan" type="checkbox" checked={removeBackground} onChange={(event) => setRemoveBackground(event.target.checked)} />
        </label>
        <button className="btn btn-primary h-12" type="button" onClick={() => void extractVideo()} disabled={!file || busy}>
          <Scissors className="h-4 w-4" />
          {busy ? "Working..." : "Extract"}
        </button>
      </div>
      {fileUrl && (
        <div className="mt-4 rounded-md border border-forge-line bg-[#0b0816] p-3">
          <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
            <video
              id={`video-trim-${animation.id}`}
              ref={videoRef}
              className="aspect-video w-full rounded border border-forge-line bg-black"
              src={fileUrl}
              controls
              muted
              onLoadedMetadata={(event) => {
                const nextDuration = event.currentTarget.duration;
                if (Number.isFinite(nextDuration)) {
                  setDuration(nextDuration);
                  setEndTime(String(Number(nextDuration.toFixed(2))));
                }
              }}
            />
            <div className="space-y-3">
              {duration > 0 && (
                <div className="space-y-3">
                  <div className="rounded-md border border-forge-line bg-[#120a24] p-3">
                    <div className="mb-2 flex items-center justify-between gap-3 text-xs text-forge-muted">
                      <span>{safeStartTime.toFixed(2)}s</span>
                      <span>{(safeEndTime - safeStartTime).toFixed(2)}s selected / {sampleStep ? sampleStep.toFixed(3) : "0.000"}s per frame</span>
                      <span>{safeEndTime.toFixed(2)}s</span>
                    </div>
                    <div className="relative h-2 rounded-full bg-[#05030a]">
                      <div
                        className="absolute h-2 rounded-full bg-forge-cyan shadow-[0_0_14px_rgba(45,247,212,0.45)]"
                        style={{
                          left: `${(safeStartTime / duration) * 100}%`,
                          width: `${Math.max(1, ((safeEndTime - safeStartTime) / duration) * 100)}%`
                        }}
                      />
                    </div>
                  </div>
                  <label>
                    <span className="label">Trim beginning</span>
                    <input
                      className="mt-2 w-full accent-forge-cyan"
                      type="range"
                      min={0}
                      max={duration}
                      step={0.05}
                      value={safeStartTime}
                      onChange={(event) => {
                        const next = Math.min(Number(event.target.value), safeEndTime - 0.05);
                        setStartTime(Number(next.toFixed(2)));
                        if (videoRef.current) videoRef.current.currentTime = next;
                      }}
                    />
                  </label>
                  <label>
                    <span className="label">Trim end</span>
                    <input
                      className="mt-2 w-full accent-forge-cyan"
                      type="range"
                      min={0}
                      max={duration}
                      step={0.05}
                      value={safeEndTime}
                      onChange={(event) => {
                        const next = Math.max(Number(event.target.value), safeStartTime + 0.05);
                        setEndTime(String(Number(next.toFixed(2))));
                        if (videoRef.current) videoRef.current.currentTime = Math.max(safeStartTime, next - 0.05);
                      }}
                    />
                  </label>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-primary" type="button" onClick={playTrimPreview}>
                  <Play className="h-4 w-4" />
                  Preview trim
                </button>
                <button className="btn" type="button" onClick={resetVideoTrim}>
                  <TimerReset className="h-4 w-4" />
                  Reset trim
                </button>
                <button className="btn" type="button" onClick={() => void extractVideo(3)} disabled={!file || busy}>
                  Every 3rd frame
                </button>
              </div>
              <p className="text-xs leading-5 text-forge-muted">
                Drag the beginning and end sliders, preview the loop, then extract. SpriteForge samples the number in Frames.
              </p>
            </div>
          </div>
        </div>
      )}

      {pendingFrames.length > 0 && (
        <div className="mt-4 rounded-md border border-forge-line bg-[#0b0816] p-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto_auto_auto] sm:items-end">
            <label>
              <span className="label">Trim start frame</span>
              <input className="field mt-1" type="number" min={0} max={pendingFrames.length - 1} value={trimStart} onChange={(event) => clampTrimStart(Number(event.target.value))} />
            </label>
            <label>
              <span className="label">Trim end frame</span>
              <input className="field mt-1" type="number" min={0} max={pendingFrames.length - 1} value={trimEnd} onChange={(event) => clampTrimEnd(Number(event.target.value))} />
            </label>
            <button className="btn" type="button" onClick={selectOnlyTrimFrames}>Select trim</button>
            <button className="btn" type="button" onClick={() => selectVisibleFrames(true)}>Select shown</button>
            <button className="btn" type="button" onClick={() => selectVisibleFrames(false)}>Clear shown</button>
            <button className="btn btn-primary" type="button" onClick={() => void saveSelectedFrames()} disabled={busy || selectedAllPendingCount === 0}>
              <Save className="h-4 w-4" />
              Save selected {selectedAllPendingCount}
            </button>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2 md:grid-cols-6 xl:grid-cols-10">
            {pendingFrames.map((frame, index) => {
              const inTrim = index >= trimStart && index <= trimEnd;
              return (
                <button
                  key={frame.url}
                  className={frame.selected && inTrim ? "rounded border border-forge-cyan bg-[#15102a] p-1" : "rounded border border-forge-line bg-[#090711] p-1 opacity-55"}
                  onClick={() => togglePendingFrame(index)}
                  type="button"
                >
                  <span className="mb-1 block text-left text-[10px] text-forge-muted">#{index}</span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={frame.url} alt={`Extracted frame ${index}`} className="checkerboard aspect-square w-full object-contain [image-rendering:pixelated]" />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {status && <p className="mt-3 text-sm text-forge-muted">{status}</p>}
      {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
    </div>
  );
}

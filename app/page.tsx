import Link from "next/link";
import { Box, Play, Upload } from "lucide-react";

export default function HomePage() {
  return (
    <section className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
      <div className="space-y-6">
        <p className="label">Game-ready sprite production</p>
        <h1 className="glow-text max-w-3xl text-5xl font-black leading-tight text-forge-ink md:text-6xl">
          SpriteForge
        </h1>
        <p className="max-w-2xl text-lg leading-8 text-forge-muted">
          Upload character art, build animation sets frame by frame, preview motion, and export a clean spritesheet bundle.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/dashboard" className="btn btn-primary">Open workspace</Link>
          <Link href="/projects/new" className="btn">New project</Link>
        </div>
      </div>
      <div className="panel p-4">
        <div className="checkerboard grid aspect-square place-items-center rounded-md border border-forge-line">
          <div className="grid grid-cols-3 gap-3">
            {[Upload, Box, Play].map((Icon, index) => (
              <div key={index} className="grid h-20 w-20 place-items-center rounded-md border border-forge-line bg-[#0d131d]">
                <Icon className="h-8 w-8 text-forge-cyan" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

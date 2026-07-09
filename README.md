# SpriteForge

SpriteForge is an AI-ready sprite sheet production workspace built with Next.js, TypeScript, Tailwind CSS, Supabase, browser canvas utilities, and JSZip.

The MVP focuses on the non-AI foundation: authenticated users create projects, upload a base character image, add animation sets, upload normalized frames, preview playback, and export production assets.

## Features

- Supabase email/password auth for local testing
- User-scoped project dashboard
- Project creation with canvas size and style label
- Character upload to Supabase Storage
- AI-assisted reference-image asset generation through OpenAI image models
- Client-side PNG normalization onto transparent square canvases
- Animation sets for idle, walk, run, jump, attack, hurt, death, or custom labels
- Multi-frame upload with stored ordering and pivot points
- Video import that extracts normalized PNG frames from MP4, WebM, or QuickTime files
- Built-in chroma key and corner-sampled background removal for transparent sprite frames
- Browser canvas animation preview with FPS, scrubber, loop, checkerboard, and solid backgrounds
- Spritesheet packing with one animation row per set
- Atlas JSON generation
- ZIP export with `spritesheet.png`, `atlas.json`, individual frames, and `project.json`
- Mock animation provider interface for future AI integration

## Tech Stack

- Next.js App Router
- TypeScript
- Tailwind CSS
- Supabase Auth, Postgres, and Storage
- HTML Canvas for normalization, preview, and spritesheet creation
- JSZip for ZIP exports

## Setup

Install dependencies:

```bash
pnpm install
```

Copy environment variables:

```bash
cp .env.example .env.local
```

Fill in:

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
OPENAI_API_KEY=
```

Run locally:

```bash
pnpm dev
```

Open `http://localhost:3000`.

## Supabase Setup

1. Create a Supabase project.
2. Open the SQL editor.
3. Run `supabase/schema.sql`.
4. Confirm the `sprite-assets` storage bucket exists and is public.
5. Enable email/password auth in Supabase Auth settings.
6. Add your local site URL to the auth redirect URLs:

```text
http://localhost:3000/**
```

The schema creates:

- `profiles`
- `projects`
- `characters`
- `animations`
- `frames`
- `exports`

Row-level security keeps data scoped to the signed-in project owner.

## Project Flow

1. Sign in.
2. Create a project from `/projects/new`.
3. Upload a base character image.
4. Add animation sets on `/projects/[id]/animations`.
5. Upload frame PNGs for each animation.
6. Preview playback on `/projects/[id]/preview`.
7. Export assets on `/projects/[id]/export`.

## Future AI Plan

Real AI generation is intentionally not implemented in this MVP. The app includes `AnimationGeneratorProvider` and `MockAnimationProvider` in `lib/animationProviders.ts`.

Future providers can implement:

```ts
generateAnimation({
  characterImageUrl,
  animationType,
  direction,
  frameCount,
  style,
  canvasSize,
  prompt
})
```

Expected integration points:

- Add provider-specific request clients in `lib/animationProviders.ts`.
- Store generated frames in the existing `frames` table.
- Reuse the current video/frame extraction, background removal, and normalization pipeline before saving outputs.
- Add project-level provider settings only after the manual workflow is stable.

## Notes

The MVP uses browser canvas APIs for image normalization and spritesheet generation. This keeps exports fast and simple for early production use. A future server-side pipeline can use Sharp for heavier processing, validation, or queued batch exports.

Generated assets use safe descriptive style presets rather than direct franchise or living-artist style prompts. The output is requested on a flat chroma key background so SpriteForge can normalize and prepare it for animation.

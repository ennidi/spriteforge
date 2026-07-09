# Deploy SpriteForge to Netlify

This lets SpriteForge run from a normal website URL instead of needing Codex or `localhost:3000`.

## 1. Push This Folder To GitHub

Netlify works best when connected to a GitHub repo.

Commit and push the SpriteForge project folder:

```bash
git init
git add .
git commit -m "Prepare SpriteForge for Netlify"
git branch -M main
git remote add origin YOUR_GITHUB_REPO_URL
git push -u origin main
```

Do not commit `.env.local`.

## 2. Create The Netlify Site

1. Go to Netlify.
2. Add new site.
3. Import from Git.
4. Pick the SpriteForge repo.
5. Netlify should read `netlify.toml`.

Build settings:

```text
Build command: pnpm build
Publish directory: .next
```

## 3. Add Environment Variables In Netlify

In Netlify:

```text
Site configuration -> Environment variables
```

Add these:

```text
NEXT_PUBLIC_SUPABASE_URL=your Supabase project URL
NEXT_PUBLIC_SUPABASE_ANON_KEY=your Supabase anon public key
OPENAI_API_KEY=optional, only needed for the AI asset generator
```

You usually do not need `SUPABASE_SERVICE_ROLE_KEY` for the current app.

## 4. Update Supabase Auth URLs

After Netlify gives you a URL like:

```text
https://your-site-name.netlify.app
```

Go to Supabase:

```text
Authentication -> URL Configuration
```

Set:

```text
Site URL:
https://your-site-name.netlify.app
```

Add redirect URL:

```text
https://your-site-name.netlify.app/**
```

Keep local testing too:

```text
http://localhost:3000/**
http://127.0.0.1:3000/**
```

## 5. Deploy

Trigger a Netlify deploy. Once it finishes, open:

```text
https://your-site-name.netlify.app
```

SpriteForge will still use your Supabase database/storage, so your projects and sprites are not stored on Codex. Codex only runs the local dev server.

## Notes

- Hosted SpriteForge will keep working when Codex is closed.
- Supabase still needs to stay active.
- Large ZIP exports happen in the browser, so keep the tab open until the download starts.
- If sign-in fails on Netlify, the Supabase Site URL or Redirect URLs are usually the issue.

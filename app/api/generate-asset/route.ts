import { NextResponse } from "next/server";
import { getAssetStylePreset } from "@/lib/stylePresets";

export const runtime = "nodejs";

const allowedSizes = new Set(["1024x1024", "1024x1536", "1536x1024"]);

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    return NextResponse.json({ error: "OPENAI_API_KEY is missing from .env.local." }, { status: 400 });
  }

  const form = await request.formData();
  const reference = form.get("reference");
  const styleId = String(form.get("styleId") ?? "arcade-fighter");
  const assetType = String(form.get("assetType") ?? "full-body game character");
  const details = String(form.get("details") ?? "");
  const size = String(form.get("size") ?? "1024x1024");

  if (!(reference instanceof File)) {
    return NextResponse.json({ error: "Upload a reference image first." }, { status: 400 });
  }

  if (!allowedSizes.has(size)) {
    return NextResponse.json({ error: "Unsupported image size." }, { status: 400 });
  }

  const style = getAssetStylePreset(styleId);
  const prompt = [
    `Create a game-ready ${assetType} based on the uploaded reference image.`,
    style.prompt,
    "Preserve the core identity and recognizable features from the reference, but redesign it as original game production art.",
    "Full body, centered, single subject, clean silhouette, no cropped limbs, no text, no watermark.",
    "Use a flat pure green chroma key background (#00ff00) so SpriteForge can remove the background cleanly.",
    "Avoid copying any existing franchise character, logo, protected costume, or living artist's exact style.",
    details.trim()
  ].filter(Boolean).join(" ");

  const imageForm = new FormData();
  imageForm.append("model", "gpt-image-2");
  imageForm.append("image", reference);
  imageForm.append("prompt", prompt);
  imageForm.append("size", size);
  imageForm.append("output_format", "png");

  const response = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`
    },
    body: imageForm
  });

  const payload = await response.json();

  if (!response.ok) {
    return NextResponse.json({ error: payload?.error?.message ?? "OpenAI image generation failed." }, { status: response.status });
  }

  const b64 = payload?.data?.[0]?.b64_json;

  if (!b64) {
    return NextResponse.json({ error: "OpenAI returned no image data." }, { status: 502 });
  }

  return NextResponse.json({ image: `data:image/png;base64,${b64}`, prompt });
}

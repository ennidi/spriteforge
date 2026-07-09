import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export function getSupabaseConfigIssue() {
  if (!supabaseUrl || !supabaseAnonKey) {
    return "Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.";
  }

  if (/your/i.test(supabaseUrl)) {
    return "NEXT_PUBLIC_SUPABASE_URL is still a placeholder. Copy your real Project URL from Supabase project settings.";
  }

  if (/your/i.test(supabaseAnonKey)) {
    return "NEXT_PUBLIC_SUPABASE_ANON_KEY is still a placeholder. Copy the anon public API key from Supabase project settings.";
  }

  try {
    const url = new URL(supabaseUrl);
    if (!url.hostname.includes("supabase")) {
      return "NEXT_PUBLIC_SUPABASE_URL should be your Supabase project URL, like https://your-project.supabase.co.";
    }
  } catch {
    return "NEXT_PUBLIC_SUPABASE_URL is not a valid URL.";
  }

  if (supabaseAnonKey.length < 100 || !supabaseAnonKey.startsWith("ey")) {
    return "NEXT_PUBLIC_SUPABASE_ANON_KEY does not look like a real Supabase anon key. Copy the anon public API key from Supabase project settings.";
  }

  return null;
}

export const supabaseConfigIssue = getSupabaseConfigIssue();
export const isSupabaseConfigured = supabaseConfigIssue === null;

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl as string, supabaseAnonKey as string)
  : null;

export function requireSupabase() {
  if (!supabase) {
    throw new Error(supabaseConfigIssue ?? "Supabase is not configured.");
  }

  return supabase;
}

import { createBrowserClient } from "@supabase/ssr";

export function supabaseNavigateur() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cle = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !cle) {
    throw new Error("Configuration Supabase manquante.");
  }
  return createBrowserClient(url, cle);
}

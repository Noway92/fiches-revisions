import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// Client lié à la session de l'utilisateur connecté (clé publique + cookies) : la RLS filtre ses données.
export async function supabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cle = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !cle) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_ANON_KEY doivent être définies.");
  }
  const jar = await cookies();
  return createServerClient(url, cle, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(aEcrire) {
        try {
          aEcrire.forEach(({ name, value, options }) => jar.set(name, value, options));
        } catch {
          // Appelé depuis un composant serveur : le proxy rafraîchit déjà la session.
        }
      },
    },
  });
}

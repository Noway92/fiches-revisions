import { dessinerIcone } from "@/lib/icone";

const TAILLES = ["192", "512"];

export function generateStaticParams() {
  return TAILLES.map((taille) => ({ taille }));
}

export async function GET(
  _requete: Request,
  ctx: { params: Promise<{ taille: string }> },
) {
  const { taille } = await ctx.params;
  if (!TAILLES.includes(taille)) return new Response("Taille inconnue.", { status: 404 });
  return dessinerIcone(Number(taille));
}

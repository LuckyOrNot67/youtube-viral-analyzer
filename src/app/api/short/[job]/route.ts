import { NextResponse } from "next/server";
import { existsSync } from "node:fs";
import { fileOf, getJob, imageDe } from "@/lib/short";
import { compteActuel } from "@/lib/http";
import { servir } from "@/lib/fichier";

export const runtime = "nodejs";

/** État de l'export (seulement pour la personne qui l'a demandé). `?image=1` : une image du Short, pour tout le monde.
 *  `?fichier=1` : la vidéo, à regarder ; avec `&telecharger=1`, à enregistrer. La vidéo est réservée aux abonnés :
 *  sans abonnement, l'écran affiche les offres. */
export async function GET(req: Request, { params }: { params: Promise<{ job: string }> }) {
  const { job: id } = await params;
  const job = getJob(id);
  const compte = await compteActuel();
  if (!job || !compte || job.uid !== compte.id) return NextResponse.json({ error: "Export introuvable ou expiré." }, { status: 404 });
  const url = new URL(req.url);
  if (!url.searchParams.has("fichier") && !url.searchParams.has("image")) {
    const { etat, progression, erreur, start, end, rendu, videoId } = job;
    return NextResponse.json({ etat, progression, erreur, start, end, rendu, videoId });
  }
  if (job.etat !== "pret" || !existsSync(fileOf(id))) return NextResponse.json({ error: job.etat === "pret" ? "Le fichier a expiré." : "Le Short n'est pas encore prêt." }, { status: job.etat === "pret" ? 404 : 409 });
  if (url.searchParams.has("image")) {
    const img = await imageDe(id).catch(() => null);
    const r = img ? await servir(req, img, { "Content-Type": "image/jpeg" }) : null;
    return r ?? NextResponse.json({ error: "Image indisponible." }, { status: 404 });
  }
  if (compte.formule === null) return NextResponse.json({ error: "Abonne-toi pour regarder et télécharger ton Short.", paywall: true }, { status: 402 });
  const telecharger = url.searchParams.has("telecharger");
  const nom = `short-${job.videoId}-${job.start}s.mp4`;
  const r = await servir(req, fileOf(id), { "Content-Type": "video/mp4", "Content-Disposition": `${telecharger ? "attachment" : "inline"}; filename="${nom}"` });
  return r ?? NextResponse.json({ error: "Le fichier a expiré." }, { status: 404 });
}

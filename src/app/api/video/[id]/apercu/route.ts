import { NextResponse } from "next/server";
import { analyseDe, lotDe, passagesDe } from "@/lib/analyses";
import { apercu, hasDownloader } from "@/lib/short";
import { servir } from "@/lib/fichier";
import { fail, UserError, compteRequis, VIDEO_ID } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 120;

/** L'aperçu d'un des passages proposés à la personne (?start=…&end=…), lu par notre lecteur : pas de lecteur YouTube,
 *  qui demande parfois de se connecter. Seul le passage regardé est téléchargé. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!VIDEO_ID.test(id)) throw new UserError("Identifiant de vidéo invalide.");
    const uid = (await compteRequis()).id;
    if (!hasDownloader()) throw new UserError("L'outil de téléchargement n'est pas installé sur le serveur (npm run setup).", 503);
    const url = new URL(req.url);
    const start = Number(url.searchParams.get("start")), end = Number(url.searchParams.get("end"));
    const a = analyseDe(id);
    const lot = a ? lotDe(uid, id, a.creeLe) : null;
    const proposes = a && lot !== null ? passagesDe(uid, id, a, lot).map((x) => ({ start: x.start, end: x.end })) : [];
    // Seulement un passage proposé à la personne (ou un moment cité, 45 s au plus) : pas de téléchargement à la carte.
    const propose = proposes.some((x) => x.start === start && x.end === end);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || (!propose && end - start > 45)) throw new UserError("Passage invalide.");
    // Les messages du téléchargement sont écrits pour la personne (YouTube bloque, vidéo privée…) : on les montre.
    const f = await apercu(id, { start, end }, []).catch((e: Error) => {
      throw new UserError(e.message.startsWith("FFmpeg") ? "L'extrait n'a pas pu être préparé. Réessaie dans un instant." : e.message, 503);
    });
    return (await servir(req, f, { "Content-Type": "video/mp4" })) ?? NextResponse.json({ error: "Aperçu indisponible." }, { status: 404 });
  } catch (e) {
    return fail(e);
  }
}

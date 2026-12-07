import { NextResponse } from "next/server";
import * as z from "zod/v4";
import { exportesPour, hasDownloader, startShort } from "@/lib/short";
import { videoDetail } from "@/lib/youtube/analyze";
import { analyseDe, lotDe, passagesDe } from "@/lib/analyses";
import { sousTitres } from "@/lib/sous-titres";
import { formule } from "@/lib/quota";
import { fail, UserError, compteRequis, VIDEO_ID } from "@/lib/http";
import LIMITES from "@/config/limites.json";

export const runtime = "nodejs";

const Body = z.object({
  videoId: z.string().regex(VIDEO_ID),
  start: z.number().min(0),
  end: z.number().positive(),
  /** Vertical : le montage auto (qui passe sur celui qui parle, ou la webcam en haut d'un stream). Horizontal : l'image entière. */
  rendu: z.enum(["vertical", "horizontal"]),
  titre: z.string().max(300).optional(),
});

/** Lance le montage d'un passage en Short ; l'écran suit ensuite sa progression (/api/short/[job]). */
export async function POST(req: Request) {
  try {
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new UserError("Demande d'export invalide.");
    const { videoId, rendu } = b.data;
    const start = Math.round(b.data.start), end = Math.round(b.data.end);
    const len = end - start;
    if (len < LIMITES.short.dureeMin || len > LIMITES.short.dureeMax) throw new UserError(`Un Short doit durer entre ${LIMITES.short.dureeMin} et ${LIMITES.short.dureeMax} secondes.`);
    if (!hasDownloader()) throw new UserError("L'outil de téléchargement n'est pas installé sur le serveur (npm run setup).", 503);
    const { video } = await videoDetail(videoId);
    if (end > video.duration + 1) throw new UserError("Ce passage dépasse la fin de la vidéo.");
    const uid = (await compteRequis()).id;

    // Shorts inclus, plafonnés par vidéo selon la formule (les deux rendus d'un même passage comptent pour un).
    const { nom, shortsParVideo } = formule();
    const faits = exportesPour(uid, videoId);
    if (!faits.some((p) => p.start === start && p.end === end) && faits.length >= shortsParVideo) {
      throw new UserError(`Ta formule ${nom} donne ${shortsParVideo} Shorts par vidéo, et tu les as tous créés pour celle-ci.`, 429);
    }
    // Les autres passages proposés à la personne seront téléchargés dans la foulée, en un seul appel.
    const a = analyseDe(videoId);
    const lot = a ? lotDe(uid, videoId, a.creeLe) : null;
    const autres = a && lot !== null ? passagesDe(uid, videoId, a, lot).map((x) => ({ start: x.start, end: x.end })) : [];

    const { job } = startShort({
      videoId, start, end, rendu, uid, titre: b.data.titre ?? "", videoTitre: video.title, autres,
      // Le montage auto s'aide des sous-titres pour savoir quand l'autre personne prend la parole.
      montage: rendu === "vertical" ? () => sousTitres(video) : undefined,
    });
    return NextResponse.json({ id: job.id });
  } catch (e) {
    return fail(e);
  }
}

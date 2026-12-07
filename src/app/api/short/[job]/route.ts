import { NextResponse } from "next/server";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { fileOf, filigraneOf, getJob, poserFiligrane } from "@/lib/short";
import { compteActuel } from "@/lib/http";

export const runtime = "nodejs";

/** État de l'export, ou le fichier MP4 avec ?fichier=1 (seulement pour la personne qui l'a demandé). Sans abonnement,
 *  le fichier lu porte le filigrane ClipFirst, et le téléchargement (?telecharger=1, la version sans filigrane) est
 *  refusé : l'écran affiche les offres. */
export async function GET(req: Request, { params }: { params: Promise<{ job: string }> }) {
  const { job: id } = await params;
  const job = getJob(id);
  const compte = await compteActuel();
  if (!job || !compte || job.uid !== compte.id) return NextResponse.json({ error: "Export introuvable ou expiré." }, { status: 404 });
  const url = new URL(req.url);
  if (!url.searchParams.has("fichier")) {
    const { etat, progression, erreur, start, end, rendu, videoId } = job;
    return NextResponse.json({ etat, progression, erreur, start, end, rendu, videoId });
  }
  if (job.etat !== "pret") return NextResponse.json({ error: "Le Short n'est pas encore prêt." }, { status: 409 });
  const telecharger = url.searchParams.has("telecharger");
  const abonne = compte.formule !== null;
  if (telecharger && !abonne) return NextResponse.json({ error: "Abonne-toi pour télécharger ton Short sans filigrane.", paywall: true }, { status: 402 });
  if (!abonne && !(await stat(fileOf(id)).catch(() => null))) return NextResponse.json({ error: "Le fichier a expiré." }, { status: 404 });
  if (!abonne) await poserFiligrane(id).catch((e) => console.warn("[short] filigrane :", (e as Error).message));
  const fichier = abonne ? fileOf(id) : filigraneOf(id);
  const s = await stat(fichier).catch(() => null);
  if (!s) return NextResponse.json({ error: "Le fichier a expiré." }, { status: 404 });
  const name = `short-${job.videoId}-${job.start}s.mp4`;
  const entetes: Record<string, string> = {
    "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "private, no-store",
    "Content-Disposition": `${telecharger ? "attachment" : "inline"}; filename="${name}"`,
  };
  // Le lecteur demande des morceaux (pour avancer dans la vidéo) : on envoie seulement le morceau demandé.
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (m && (m[1] || m[2])) {
    const debut = m[1] ? Number(m[1]) : Math.max(0, s.size - Number(m[2]));
    const fin = m[1] && m[2] ? Math.min(Number(m[2]), s.size - 1) : s.size - 1;
    if (debut > fin || debut >= s.size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${s.size}` } });
    return new Response(lire(fichier, debut, fin), { status: 206, headers: { ...entetes, "Content-Range": `bytes ${debut}-${fin}/${s.size}`, "Content-Length": String(fin - debut + 1) } });
  }
  return new Response(lire(fichier, 0, s.size - 1), { headers: { ...entetes, "Content-Length": String(s.size) } });
}

/** Le fichier, de `debut` à `fin` inclus. Le lecteur coupe souvent en route (il change de morceau) : on s'arrête
 *  proprement, sans erreur. */
function lire(fichier: string, debut: number, fin: number): ReadableStream<Uint8Array> {
  const rs = createReadStream(fichier, { start: debut, end: fin });
  let fini = false;
  return new ReadableStream<Uint8Array>({
    start(ctl) {
      rs.on("data", (c) => { if (fini) return; try { ctl.enqueue(new Uint8Array(c as Buffer)); } catch { fini = true; rs.destroy(); } });
      rs.on("end", () => { if (!fini) { fini = true; try { ctl.close(); } catch {} } });
      rs.on("error", (e) => { if (!fini) { fini = true; try { ctl.error(e); } catch {} } });
    },
    cancel() { fini = true; rs.destroy(); },
  });
}

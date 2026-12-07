import "server-only";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";

/** Envoie un fichier, ou seulement le morceau demandé par le lecteur (Range) pour qu'on puisse avancer dans la vidéo.
 *  null si le fichier n'existe pas. */
export async function servir(req: Request, fichier: string, entetes: Record<string, string>): Promise<Response | null> {
  const s = await stat(fichier).catch(() => null);
  if (!s) return null;
  const base = { "Accept-Ranges": "bytes", "Cache-Control": "private, no-store", ...entetes };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (m && (m[1] || m[2])) {
    const debut = m[1] ? Number(m[1]) : Math.max(0, s.size - Number(m[2]));
    const fin = m[1] && m[2] ? Math.min(Number(m[2]), s.size - 1) : s.size - 1;
    if (debut > fin || debut >= s.size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${s.size}` } });
    return new Response(lire(fichier, debut, fin), { status: 206, headers: { ...base, "Content-Range": `bytes ${debut}-${fin}/${s.size}`, "Content-Length": String(fin - debut + 1) } });
  }
  return new Response(lire(fichier, 0, s.size - 1), { headers: { ...base, "Content-Length": String(s.size) } });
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

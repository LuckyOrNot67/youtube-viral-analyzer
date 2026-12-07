import { NextResponse } from "next/server";
import LISTE from "@/config/createurs.json";
import { resolveChannel } from "@/lib/youtube/analyze";
import type { Createur } from "@/lib/fil";
import { fail } from "@/lib/http";

export const runtime = "nodejs";

/** Sous ce seuil, un @ de la liste qui pointe vers une petite chaîne (nom repris, erreur de @) est écarté. */
const MIN = 100_000;

/** Les gros créateurs français de la liste, retrouvés sur YouTube (1 unité chacun, gardés 7 jours), les plus gros
 *  d'abord : la barre de recherche les propose dès les premières lettres. */
export async function GET() {
  try {
    const trouves = await Promise.all(LISTE.chaines.map((x) => resolveChannel(x.startsWith("@") ? { kind: "handle", handle: x } : { kind: "channelId", id: x }).catch(() => null)));
    const vus = new Set<string>();
    const createurs: Createur[] = [];
    for (const c of trouves) {
      if (!c || (c.subs ?? 0) < MIN || vus.has(c.id)) continue;
      vus.add(c.id);
      createurs.push({ id: c.id, titre: c.title, avatar: c.avatar || null, handle: c.handle, abonnes: c.subs });
    }
    createurs.sort((a, b) => (b.abonnes ?? 0) - (a.abonnes ?? 0));
    return NextResponse.json({ createurs }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    return fail(e);
  }
}

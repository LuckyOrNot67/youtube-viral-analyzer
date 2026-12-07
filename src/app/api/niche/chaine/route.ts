import { NextResponse } from "next/server";
import { ABONNES_MIN, chaineAEssayer, estChaineSure } from "@/lib/fil";
import { resolveChannel } from "@/lib/youtube/analyze";
import { YouTubeError } from "@/lib/youtube/client";
import { fail, userId } from "@/lib/http";

export const runtime = "nodejs";

// Pendant qu'on tape dans la barre, pour un créateur absent de la liste des gros : la chaîne YouTube à ce @ (1 unité
// de quota, gardée en cache). Une petite chaîne n'est proposée que si on a tapé son @ ou son lien soi-même. Les noms
// sans chaîne sont retenus 6 h pour ne pas redemander YouTube à chaque lettre.
const introuvables = new Map<string, number>();
const OUBLI = 6 * 3600_000;

export async function GET(req: Request) {
  try {
    await userId();
    const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 300);
    const p = chaineAEssayer(q);
    const cle = p ? JSON.stringify(p).toLowerCase() : "";
    if (!p || (introuvables.get(cle) ?? 0) > Date.now()) return NextResponse.json({ chaine: null });
    try {
      const c = await resolveChannel(p);
      if (!estChaineSure(q) && (c.subs ?? 0) < ABONNES_MIN) return NextResponse.json({ chaine: null });
      return NextResponse.json({ chaine: { id: c.id, titre: c.title, avatar: c.avatar || null, handle: c.handle, abonnes: c.subs } });
    } catch (e) {
      if (!(e instanceof YouTubeError && e.status === 404)) throw e;
      introuvables.set(cle, Date.now() + OUBLI);
      return NextResponse.json({ chaine: null });
    }
  } catch (e) {
    return fail(e);
  }
}

import { NextResponse } from "next/server";
import { existsSync } from "node:fs";
import { db } from "@/lib/db";
import { fileOf } from "@/lib/short";
import { compteRequis, fail } from "@/lib/http";

export const runtime = "nodejs";

type Row = { id: string; video: string; start: number; end: number; cadrage: string; titre: string; video_titre: string; at: number };

/** Les Shorts prêts du compte, du plus récent au plus ancien (ceux dont le fichier a expiré ne sont plus là). */
export async function GET() {
  try {
    const c = await compteRequis();
    const rows = db().prepare("SELECT id, video, start, end, cadrage, titre, video_titre, at FROM shorts WHERE user = ? AND etat = 'pret' AND partie IS NULL ORDER BY at DESC LIMIT 200").all(c.id) as Row[];
    const shorts = rows.filter((r) => existsSync(fileOf(r.id))).map((r) => ({
      id: r.id, videoId: r.video, duree: r.end - r.start, rendu: r.cadrage === "horizontal" ? "horizontal" : "vertical", titre: r.titre, videoTitre: r.video_titre, at: r.at,
    }));
    return NextResponse.json({ shorts });
  } catch (e) {
    return fail(e);
  }
}

import { NextResponse } from "next/server";
import * as z from "zod/v4";
import { enregistrerNiche, nicheDe } from "@/lib/niche";
import { fail, UserError, userId } from "@/lib/http";

export const runtime = "nodejs";

/** La niche de la personne (null tant qu'elle n'en a pas). */
export async function GET() {
  try {
    return NextResponse.json({ niche: nicheDe(await userId()) });
  } catch (e) {
    return fail(e);
  }
}

const Body = z.object({ mots: z.array(z.string().max(100)).max(20), chaines: z.array(z.string().max(300)).max(20) });

/** Enregistre la niche : chaque chaîne est retrouvée sur YouTube. Sinon, les saisies refusées et pourquoi (400). */
export async function PUT(req: Request) {
  try {
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new UserError("Niche invalide.");
    const r = await enregistrerNiche(await userId(), b.data.mots, b.data.chaines);
    return NextResponse.json(r, { status: "erreurs" in r ? 400 : 200 });
  } catch (e) {
    return fail(e);
  }
}

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import * as z from "zod/v4";
import { changerMotDePasse, verifier } from "@/lib/compte";
import { compteRequis, fail, SESSION, UserError } from "@/lib/http";

export const runtime = "nodejs";

const Body = z.object({ actuel: z.string().max(200), nouveau: z.string().max(200) });

/** Change le mot de passe (l'actuel est demandé). Les autres appareils sont déconnectés. */
export async function POST(req: Request) {
  try {
    const c = await compteRequis();
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new UserError("Demande invalide.");
    if (!verifier(c.email, b.data.actuel)) throw new UserError("Le mot de passe actuel n'est pas le bon.", 401);
    if (b.data.nouveau.length < 8) throw new UserError("Le nouveau mot de passe doit faire au moins 8 caractères.");
    changerMotDePasse(c.id, b.data.nouveau, (await cookies()).get(SESSION)?.value);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

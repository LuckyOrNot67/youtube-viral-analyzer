import { NextResponse } from "next/server";
import * as z from "zod/v4";
import { creerCompte, emailValide, ouvrirSession, reprendreNiche } from "@/lib/compte";
import { anonymeId, fail, SESSION, UserError } from "@/lib/http";

export const runtime = "nodejs";

const Body = z.object({ email: z.string().max(200), mdp: z.string().max(200) });

/** Crée le compte et connecte l'appareil. Le compte reprend la niche et les Shorts déjà faits sur cet appareil. */
export async function POST(req: Request) {
  try {
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new UserError("Demande invalide.");
    if (!emailValide(b.data.email.trim())) throw new UserError("Cet email n'a pas l'air valide.");
    if (b.data.mdp.length < 8) throw new UserError("Le mot de passe doit faire au moins 8 caractères.");
    const anonyme = await anonymeId();
    const c = creerCompte(b.data.email, b.data.mdp, anonyme);
    if (c === "pris") throw new UserError("Un compte existe déjà avec cet email : connecte-toi.", 409);
    reprendreNiche(anonyme, c.id);
    const { token, maxAge } = ouvrirSession(c.id);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION, token, { httpOnly: true, sameSite: "lax", maxAge, path: "/", secure: process.env.NODE_ENV === "production" && process.env.COOKIE_NON_SECURISE !== "1" && !req.url.startsWith("http://localhost") });
    return res;
  } catch (e) {
    return fail(e);
  }
}

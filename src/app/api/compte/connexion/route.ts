import { NextResponse } from "next/server";
import * as z from "zod/v4";
import { ouvrirSession, reprendreNiche, verifier } from "@/lib/compte";
import { anonymeId, fail, SESSION, UserError } from "@/lib/http";

export const runtime = "nodejs";

const Body = z.object({ email: z.string().max(200), mdp: z.string().max(200) });

/** Connecte l'appareil au compte. Une niche choisie avant de se connecter rejoint le compte s'il n'en a pas. */
export async function POST(req: Request) {
  try {
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new UserError("Demande invalide.");
    const c = verifier(b.data.email, b.data.mdp);
    if (!c) throw new UserError("Email ou mot de passe incorrect.", 401);
    reprendreNiche(await anonymeId(), c.id);
    const { token, maxAge } = ouvrirSession(c.id);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION, token, { httpOnly: true, sameSite: "lax", maxAge, path: "/", secure: process.env.NODE_ENV === "production" && process.env.COOKIE_NON_SECURISE !== "1" && !req.url.startsWith("http://localhost") });
    return res;
  } catch (e) {
    return fail(e);
  }
}

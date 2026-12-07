import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { QuotaError } from "./quota";
import { YouTubeError } from "./youtube/client";
import { compteDeSession, type Compte } from "./compte";

// Qui fait la demande : le compte connecté (cookie de session), sinon un identifiant anonyme de l'appareil (cookie).
// La recherche marche sans compte ; les résultats, les vidéos et les Shorts demandent d'être connecté.
const UID = "yva_uid";
export const SESSION = "cf_session";

/** L'identifiant anonyme de l'appareil (créé au besoin). */
export async function anonymeId(): Promise<string> {
  const jar = await cookies();
  let id = jar.get(UID)?.value;
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
    id = randomUUID();
    jar.set(UID, id, { httpOnly: true, sameSite: "lax", maxAge: 365 * 86400, path: "/" });
  }
  return id;
}

/** Le compte connecté, ou null. */
export async function compteActuel(): Promise<Compte | null> {
  return compteDeSession((await cookies()).get(SESSION)?.value);
}

export async function userId(): Promise<string> {
  return (await compteActuel())?.id ?? anonymeId();
}

/** Le compte connecté, sinon une erreur 401 (l'écran envoie vers la connexion). */
export async function compteRequis(): Promise<Compte> {
  const c = await compteActuel();
  if (!c) throw new UserError("Connecte-toi pour continuer.", 401);
  return c;
}

/** Erreurs connues → message clair ; le reste → message générique (le détail reste dans les journaux du serveur). */
export function fail(e: unknown) {
  if (e instanceof QuotaError) return NextResponse.json({ error: e.message, quota: e.scope }, { status: 429 });
  if (e instanceof YouTubeError) return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error("[api]", e);
  return NextResponse.json({ error: "Une erreur est survenue. Réessaie dans un instant." }, { status: 500 });
}

export class UserError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

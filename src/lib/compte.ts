import "server-only";
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import LIMITES from "@/config/limites.json";

// Les comptes : un email et un mot de passe (haché avec scrypt, jamais gardé en clair), une session par appareil
// (cookie), et l'abonnement choisi. L'identifiant du compte est celui de la personne dans toute l'appli (niche,
// Shorts, compteurs) : à l'inscription, il reprend l'identifiant anonyme de l'appareil, donc rien n'est perdu.

export type NomFormule = "createur" | "expert" | "pro";
export type Periode = "mois" | "annee";
export type Compte = { id: string; email: string; formule: NomFormule | null; periode: Periode | null; abonneLe: number | null };
type Row = { id: string; email: string; hash: string; sel: string; formule: string | null; periode: string | null; abonne_le: number | null; at: number };

const SESSION_JOURS = 60;
export const FORMULES = ["createur", "expert", "pro"] as const;

function tables() {
  const d = db();
  d.exec(`
    CREATE TABLE IF NOT EXISTS comptes (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, hash TEXT NOT NULL, sel TEXT NOT NULL,
      formule TEXT, periode TEXT, abonne_le INTEGER, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, compte TEXT NOT NULL, expire INTEGER NOT NULL);
  `);
  return d;
}

const versCompte = (r: Row): Compte => ({
  id: r.id, email: r.email, abonneLe: r.abonne_le,
  formule: FORMULES.find((f) => f === r.formule) ?? null, periode: r.periode === "annee" ? "annee" : r.periode === "mois" ? "mois" : null,
});
const hacher = (mdp: string, sel: string) => scryptSync(mdp, sel, 64).toString("hex");
export const normaliserEmail = (e: string) => e.trim().toLowerCase();
export const emailValide = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 200;

/** Crée le compte. `anonyme` : l'identifiant de l'appareil, repris s'il n'est pas déjà celui d'un compte. */
export function creerCompte(email: string, mdp: string, anonyme: string): Compte | "pris" {
  const d = tables();
  const e = normaliserEmail(email);
  if (d.prepare("SELECT 1 FROM comptes WHERE email = ?").get(e)) return "pris";
  const id = d.prepare("SELECT 1 FROM comptes WHERE id = ?").get(anonyme) ? randomUUID() : anonyme;
  const sel = randomBytes(16).toString("hex");
  d.prepare("INSERT INTO comptes (id, email, hash, sel, at) VALUES (?, ?, ?, ?, ?)").run(id, e, hacher(mdp, sel), sel, Date.now());
  return { id, email: e, formule: null, periode: null, abonneLe: null };
}

/** Le compte si l'email et le mot de passe correspondent. */
export function verifier(email: string, mdp: string): Compte | null {
  const r = tables().prepare("SELECT * FROM comptes WHERE email = ?").get(normaliserEmail(email)) as Row | undefined;
  if (!r) { hacher(mdp, "0".repeat(32)); return null; }
  const a = Buffer.from(hacher(mdp, r.sel), "hex"), b = Buffer.from(r.hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b) ? versCompte(r) : null;
}

export function ouvrirSession(compte: string): { token: string; maxAge: number } {
  const token = randomBytes(32).toString("hex");
  tables().prepare("INSERT INTO sessions (token, compte, expire) VALUES (?, ?, ?)").run(token, compte, Date.now() + SESSION_JOURS * 86400_000);
  return { token, maxAge: SESSION_JOURS * 86400 };
}

export function fermerSession(token: string) {
  tables().prepare("DELETE FROM sessions WHERE token = ?").run(token);
}

export function compteDeSession(token: string | undefined): Compte | null {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const r = tables().prepare("SELECT c.* FROM sessions s JOIN comptes c ON c.id = s.compte WHERE s.token = ? AND s.expire > ?").get(token, Date.now()) as Row | undefined;
  return r ? versCompte(r) : null;
}

/** La recherche faite sur cet appareil juste avant de se connecter (mots-clés, chaînes) devient celle du compte :
 *  c'est elle que la personne veut voir. Sans recherche sur l'appareil, le compte garde la sienne. */
export function reprendreNiche(depuis: string, vers: string) {
  if (depuis === vers) return;
  const d = db();
  if (!d.prepare("SELECT 1 FROM niche WHERE user = ?").get(depuis)) return;
  d.prepare("DELETE FROM niche WHERE user = ?").run(vers);
  d.prepare("UPDATE niche SET user = ? WHERE user = ?").run(vers, depuis);
}

/** Nouveau mot de passe ; les autres appareils sont déconnectés (la session `garder` reste ouverte). */
export function changerMotDePasse(compte: string, mdp: string, garder: string | undefined) {
  const sel = randomBytes(16).toString("hex");
  const d = tables();
  d.prepare("UPDATE comptes SET hash = ?, sel = ? WHERE id = ?").run(hacher(mdp, sel), sel, compte);
  d.prepare("DELETE FROM sessions WHERE compte = ? AND token != ?").run(compte, garder ?? "");
}

export function abonner(compte: string, formule: NomFormule, periode: Periode) {
  tables().prepare("UPDATE comptes SET formule = ?, periode = ?, abonne_le = ? WHERE id = ?").run(formule, periode, Date.now(), compte);
}

export function resilier(compte: string) {
  tables().prepare("UPDATE comptes SET formule = NULL, periode = NULL, abonne_le = NULL WHERE id = ?").run(compte);
}

/** Le paiement (Whop) n'est pas encore branché : en attendant, choisir une offre l'active sans payer (mode test). */
export const paiementBranche = () => Boolean(process.env.WHOP_API_KEY);

/** Les offres telles qu'on les présente. */
export function offres() {
  const F = LIMITES.formules;
  return FORMULES.map((id) => ({ id, nom: F[id].nom, prixMois: F[id].prixMois, prixMoisAnnuel: F[id].prixMoisAnnuel, recherchesParJour: F[id].recherchesParJour, videosParMois: F[id].videosParMois, shortsParVideo: F[id].shortsParVideo }));
}

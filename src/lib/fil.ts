// Les règles de la niche et du fil, pures (sans réseau ni base) pour être testées.
// La niche : des créateurs YouTube et des sujets. Le fil :
//   - des créateurs seuls : leurs vidéos longues de la dernière année ;
//   - des créateurs et des sujets : les vidéos de CES créateurs qui parlent de ces sujets, toutes dates confondues
//     (Squeezie + « imposteur » = la série de Squeezie, pas celle d'un inconnu) ;
//   - des sujets seuls : les vidéos en français récentes qui en parlent, toutes chaînes confondues.
// Toujours de la plus virale à la moins, chacune avec ce qui l'a fait remonter.

import { parseInput, type Parsed } from "./parse.ts";
import { motsDe, parleDe } from "./sujet.ts";
import type { ScoredVideo } from "./types";

export const MOTS_MAX = 5;
export const CHAINES_MAX = 10;
/** Sans sujet, les vidéos d'un créateur de la dernière année. */
export const JOURS_CHAINE = 365;
/** Durée au-delà de laquelle une vidéo est longue (pas un Short), en secondes. */
const SHORT_MAX = 180;
export const FIL_MAX = 60;

/** Les sujets tels que tapés : sans espaces en trop, sans doublon (casse ignorée), 5 au plus, 40 caractères chacun. */
export function nettoyerMots(brut: string[]): string[] {
  const out: string[] = [];
  for (const m of brut.map((x) => x.trim().replace(/\s+/g, " ").slice(0, 40)).filter(Boolean)) {
    if (!out.some((o) => o.toLowerCase() === m.toLowerCase())) out.push(m);
  }
  return out.slice(0, MOTS_MAX);
}

/** Ce que la personne a tapé pour une chaîne : « @squeezie », « squeezie », un lien de chaîne, ou son identifiant.
 *  Un nom seul (sans espace) est pris comme le @ de la chaîne. Rend de quoi la retrouver, ou la raison du refus. */
export function versChaine(brut: string): Extract<Parsed, { kind: "handle" | "channelId" | "username" }> | { kind: "invalid"; reason: string } {
  const s = brut.trim();
  if (/^[A-Za-z0-9._\-·]{3,30}$/.test(s) && !/^UC[A-Za-z0-9_-]{22}$/.test(s)) return { kind: "handle", handle: `@${s}` };
  const p = parseInput(s);
  if (p.kind === "handle" || p.kind === "channelId" || p.kind === "username") return p;
  if (p.kind === "video") return { kind: "invalid", reason: "C'est le lien d'une vidéo : colle plutôt le lien de la chaîne (youtube.com/@nom)." };
  if (p.kind === "invalid") return p;
  return { kind: "invalid", reason: "Écris le @ de la chaîne (par exemple @squeezie) ou colle son lien." };
}

type VideoBrute = { title: string; tags?: string[]; duration: number; publishedAt: string };

/** Les sujets dont parle une vidéo, d'après son titre et ses tags (la description d'un créateur cite tout et
 *  n'importe quoi : on ne la lit pas ici). */
export function sujetsDe(v: VideoBrute, sujets: string[]): string[] {
  return sujets.filter((s) => parleDe({ title: v.title, description: "", tags: v.tags }, motsDe(s)));
}

/** Les vidéos d'un créateur gardées dans le fil : longues ; avec des sujets, celles qui en parlent (toutes dates) ;
 *  sans sujet, celles de la dernière année. */
export function videosDuCreateur<V extends VideoBrute>(videos: V[], sujets: string[], now: number): V[] {
  return videos.filter((v) => v.duration > SHORT_MAX
    && (sujets.length ? sujetsDe(v, sujets).length > 0 : now - Date.parse(v.publishedAt) <= JOURS_CHAINE * 86400_000));
}

/** Une source du fil : un créateur ou un sujet, avec les vidéos qu'elle a ramenées. */
export type Source = { etiquette: string; videos: ScoredVideo[] };
export type Entree = { video: ScoredVideo; sources: string[] };

/** Le fil : les vidéos longues de toutes les sources, sans doublon (une vidéo ramenée par deux sources garde les deux
 *  étiquettes), de la plus virale à la moins, `max` au plus. */
export function fusionner(sources: Source[], max = FIL_MAX): Entree[] {
  const parId = new Map<string, Entree>();
  for (const src of sources) {
    for (const v of src.videos) {
      if (v.s.isShort) continue;
      const deja = parId.get(v.id);
      if (deja) { if (!deja.sources.includes(src.etiquette)) deja.sources.push(src.etiquette); }
      else parId.set(v.id, { video: v, sources: [src.etiquette] });
    }
  }
  return [...parId.values()]
    .sort((a, b) => b.video.s.score - a.video.s.score || Date.parse(b.video.publishedAt) - Date.parse(a.video.publishedAt))
    .slice(0, max);
}

// ——— La barre de recherche : on tape un créateur ou un sujet. ———

/** Pour comparer ce qui est tapé au nom d'une chaîne : sans casse, accents, espaces ni ponctuation. */
export const normaliser = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** La saisie désigne forcément une chaîne : un @, un lien YouTube ou un identifiant de chaîne. */
export function estChaineSure(saisie: string): boolean {
  const s = saisie.trim();
  return s.startsWith("@") || /youtube\.com|youtu\.be/i.test(s) || /^UC[A-Za-z0-9_-]{22}$/.test(s);
}

/** La chaîne à essayer pour une saisie : « Mister V » → @MisterV, « squeezie » → @squeezie. null si rien de plausible. */
export function chaineAEssayer(saisie: string): Exclude<ReturnType<typeof versChaine>, { kind: "invalid" }> | null {
  const s = saisie.trim();
  if (estChaineSure(s)) { const p = versChaine(s); return p.kind === "invalid" ? null : p; }
  const colle = s.replace(/\s+/g, "");
  return /^[A-Za-z0-9._\-·]{3,30}$/.test(colle) ? { kind: "handle", handle: `@${colle}` } : null;
}

/** En dessous, une chaîne trouvée par son @ n'est pas proposée (sauf si on a tapé le @ soi-même) : personne ne
 *  cherche un créateur à 3 abonnés. */
export const ABONNES_MIN = 20_000;

export type Createur = { id: string; titre: string; avatar: string | null; handle: string | null; abonnes: number | null };

/** Les créateurs connus dont le nom ou le @ commence par ce qui est tapé (« squee » → Squeezie, « carl » → McFly &
 *  Carlito), le début du nom d'abord, puis les plus gros. */
export function createursPour(saisie: string, liste: Createur[], max = 4): Createur[] {
  const q = normaliser(saisie);
  if (q.length < 2) return [];
  const rang = (c: Createur) => {
    if (normaliser(c.titre).startsWith(q) || normaliser(c.handle ?? "").startsWith(q)) return 0;
    const mots = c.titre.split(/[\s&\-_.]+/).map(normaliser).filter(Boolean);
    return mots.some((m) => m.startsWith(q)) ? 1 : -1;
  };
  return liste
    .map((c) => ({ c, r: rang(c) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || (b.c.abonnes ?? 0) - (a.c.abonnes ?? 0))
    .slice(0, max)
    .map((x) => x.c);
}

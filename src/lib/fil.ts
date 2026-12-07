// Les règles de la niche et du fil, pures (sans réseau ni base) pour être testées.
// La niche : quelques mots-clés et quelques chaînes YouTube (les influenceurs que la personne suit). Le fil : leurs
// vidéos longues récentes, de la plus virale à la moins, chacune avec ce qui l'a fait remonter (un mot, une chaîne).

import { parseInput, type Parsed } from "./parse.ts";
import type { ScoredVideo } from "./types";

export const MOTS_MAX = 5;
export const CHAINES_MAX = 10;
/** Le fil ne garde que les vidéos de moins de 30 jours : ce qui perce en ce moment. */
export const JOURS_MAX = 30;
export const FIL_MAX = 40;

/** Les mots-clés tels que tapés : sans espaces en trop, sans doublon (casse ignorée), 5 au plus, 40 caractères chacun. */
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

/** Une source du fil : un mot-clé ou une chaîne, avec les vidéos qu'elle a ramenées. */
export type Source = { etiquette: string; videos: ScoredVideo[] };
export type Entree = { video: ScoredVideo; sources: string[] };

/** Le fil : les vidéos longues de moins de `jours` jours de toutes les sources, sans doublon (une vidéo ramenée par
 *  deux sources garde les deux étiquettes), de la plus virale à la moins, `max` au plus. */
export function fusionner(sources: Source[], now: number, jours = JOURS_MAX, max = FIL_MAX): Entree[] {
  const parId = new Map<string, Entree>();
  for (const src of sources) {
    for (const v of src.videos) {
      if (v.s.isShort || now - Date.parse(v.publishedAt) > jours * 86400_000) continue;
      const deja = parId.get(v.id);
      if (deja) { if (!deja.sources.includes(src.etiquette)) deja.sources.push(src.etiquette); }
      else parId.set(v.id, { video: v, sources: [src.etiquette] });
    }
  }
  return [...parId.values()]
    .sort((a, b) => b.video.s.score - a.video.s.score || Date.parse(b.video.publishedAt) - Date.parse(a.video.publishedAt))
    .slice(0, max);
}

// ——— La barre de recherche unique : on tape un sujet ou un créateur, l'app propose les deux. ———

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

/** Une chaîne trouvée pour la saisie passe avant le sujet si la saisie la désignait clairement, ou si elle porte
 *  exactement ce nom et pèse au moins 10 000 abonnés (« squeezie » → SQUEEZIE ; « gta » ne donne pas une petite chaîne « GTA »). */
export function chaineDabord(saisie: string, titre: string, abonnes: number | null): boolean {
  if (estChaineSure(saisie)) return true;
  return normaliser(titre) === normaliser(saisie) && (abonnes ?? 0) >= 10_000;
}

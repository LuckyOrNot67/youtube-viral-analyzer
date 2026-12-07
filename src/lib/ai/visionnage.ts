import "server-only";
import { cacheGet, cacheSet } from "../db";
import { fmtTime } from "../parse";
import { enLignes, sousTitres } from "../sous-titres";
import type { Video } from "../types";
import { commentsOf } from "./comments";
import { citedMoments } from "./moments";
import { geminiWatchYouTube, jsonIn } from "./models";
import LIMITES from "@/config/limites.json";

// Gemini regarde la vidéo par son lien (aucun téléchargement de notre côté) et note les passages qui feraient de bons
// Shorts. Gardé 7 jours, pour tout le monde : une même vidéo n'est regardée qu'une fois.

export const DUREE_MAX_VIDEO = 3 * 3600;
/** Un grand choix pour que chaque groupe de personnes reçoive des passages différents : environ un toutes les 2 min. */
export const nbPassages = (duree: number) => Math.max(8, Math.min(LIMITES.analyse.passagesMax, Math.round(duree / 120)));

/** Ce que Gemini a noté, brut : extraits.ts le vérifie. */
export type Visionnage = { passages: unknown; creeLe: number };

const g = globalThis as unknown as { __yvaVision?: Map<string, Promise<Visionnage>> };
const enCours = (g.__yvaVision ??= new Map());

export async function regarder(v: Video): Promise<Visionnage> {
  if (v.duration > DUREE_MAX_VIDEO) throw new Error(`Vidéo trop longue (plus de ${DUREE_MAX_VIDEO / 3600} h).`);
  const key = `vision3:${v.id}`;
  // Les visionnages d'avant (« vision2 ») préparaient aussi les histoires ; leurs passages restent bons : pas besoin de
  // repayer Gemini.
  const deja = cacheGet<Visionnage>(key) ?? cacheGet<Visionnage>(`vision2:${v.id}`);
  if (deja) return { passages: deja.passages, creeLe: deja.creeLe };
  // Deux personnes qui lancent la même vidéo en même temps : un seul appel à Gemini.
  const encore = enCours.get(v.id);
  if (encore) return encore;
  const p = (async () => {
    const moments = citedMoments(await commentsOf(v.id).catch(() => []), v.duration);
    const phrases = await sousTitres(v);
    const raw = jsonIn(await geminiWatchYouTube(v.id, v.duration, prompt(v, moments.map((m) => m.t), enLignes(phrases)), v.id));
    const value: Visionnage = { passages: Array.isArray(raw) ? raw : (raw as { passages?: unknown })?.passages ?? [], creeLe: Date.now() };
    cacheSet(key, value, LIMITES.cache.extraitsHeures);
    return value;
  })();
  enCours.set(v.id, p);
  try { return await p; } finally { enCours.delete(v.id); }
}

function prompt(v: Video, cites: number[], sousTitresEnLignes: string): string {
  const n = nbPassages(v.duration);
  return `Regarde cette vidéo YouTube en entier (« ${v.title} », ${fmtTime(v.duration)}). Note ${n} passages différents, qui ne se chevauchent pas, pour en faire des vidéos courtes (Shorts, Reels, TikTok), répartis sur toute la vidéo : les plus forts d'abord, puis les bons passages qui restent (ils seront notés ensuite). Tu ne coupes rien toi-même : tu notes seulement les minutages.

Un bon passage :
- se comprend sans avoir vu le reste de la vidéo ;
- commence fort (pas au milieu d'une phrase) et se termine sur une chute ou une conclusion claire ;
- dure entre 20 et 60 secondes (90 au maximum) ;
- contient une révélation, une réaction forte, une histoire courte, une info surprenante, une réponse claire, un débat, un moment drôle, une démonstration, une transformation, un conseil concret ou une phrase marquante.
${cites.length ? `Des spectateurs citent ces moments dans les commentaires (à vérifier dans la vidéo) : ${cites.map(fmtTime).join(", ")}.\n` : ""}
Règles : les minutages doivent correspondre à ce qu'on voit et entend réellement. N'invente rien.
${sousTitresEnLignes ? `\nSous-titres de la vidéo, avec leurs minutages, pour commencer et couper pile en début et fin de phrase :\n${sousTitresEnLignes}\n` : ""}
Réponds UNIQUEMENT avec un objet JSON, sans texte autour :
{"passages": [{"start": secondes depuis le début (nombre), "end": secondes (nombre), "type": "révélation|réaction|histoire|info|réponse|débat|drôle|démo|transformation|conseil|phrase", "premiere_phrase": "la première phrase prononcée dans le passage, mot pour mot", "resume": "ce qui se passe, en une phrase"}]}`;
}

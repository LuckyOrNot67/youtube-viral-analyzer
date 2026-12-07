import "server-only";
import { db } from "./db";
import { fusionner, nettoyerMots, versChaine, CHAINES_MAX, type Entree, type Source } from "./fil";
import { analyzeChannel, analyzeTopic, resolveChannel } from "./youtube/analyze";
import { YouTubeError } from "./youtube/client";

// La niche de chaque personne (ses mots-clés et ses influenceurs), gardée en base, et son fil : ce qui perce en ce
// moment chez ses influenceurs et sur ses mots-clés, du plus viral au moins viral.

/** Une chaîne suivie, telle qu'on la montre (retrouvée sur YouTube à l'enregistrement). */
export type ChaineSuivie = { id: string; titre: string; avatar: string | null; handle: string | null };
export type Niche = { mots: string[]; chaines: ChaineSuivie[] };

export function nicheDe(uid: string): Niche | null {
  const r = db().prepare("SELECT mots, chaines FROM niche WHERE user = ?").get(uid) as { mots: string; chaines: string } | undefined;
  return r ? { mots: JSON.parse(r.mots), chaines: JSON.parse(r.chaines) } : null;
}

/** Enregistre la niche. Chaque chaîne tapée est retrouvée sur YouTube ; celles qu'on ne trouve pas sont rendues avec
 *  la raison, et rien n'est enregistré tant qu'il en reste. */
export async function enregistrerNiche(uid: string, motsBruts: string[], chainesBrutes: string[]): Promise<{ niche: Niche } | { erreurs: { saisie: string; raison: string }[] }> {
  const mots = nettoyerMots(motsBruts);
  const saisies = [...new Set(chainesBrutes.map((c) => c.trim()).filter(Boolean))].slice(0, CHAINES_MAX);
  // Chaque saisie est cherchée en même temps ; le résultat garde l'ordre dans lequel la personne les a tapées.
  const resultats = await Promise.all(saisies.map(async (saisie): Promise<ChaineSuivie | { saisie: string; raison: string }> => {
    const p = versChaine(saisie);
    if (p.kind === "invalid") return { saisie, raison: p.reason };
    try {
      const c = await resolveChannel(p);
      return { id: c.id, titre: c.title, avatar: c.avatar || null, handle: c.handle };
    } catch (e) {
      return { saisie, raison: e instanceof YouTubeError ? "Chaîne introuvable sur YouTube." : "YouTube ne répond pas, réessaie." };
    }
  }));
  const erreurs = resultats.filter((r): r is { saisie: string; raison: string } => "raison" in r);
  if (erreurs.length) return { erreurs };
  const chaines = resultats.filter((r): r is ChaineSuivie => "id" in r).filter((c, i, l) => l.findIndex((x) => x.id === c.id) === i);
  if (!mots.length && !chaines.length) return { erreurs: [{ saisie: "", raison: "Ajoute au moins un mot-clé ou une chaîne." }] };
  db().prepare("INSERT OR REPLACE INTO niche (user, mots, chaines, at) VALUES (?, ?, ?, ?)").run(uid, JSON.stringify(mots), JSON.stringify(chaines), Date.now());
  return { niche: { mots, chaines } };
}

/** Le fil de la niche. Les chaînes : leurs dernières vidéos, chacune comparée aux autres de la chaîne. Les
 *  mots-clés : les vidéos longues en français des 7 derniers jours qui en parlent. Tout est en cache (YouTube n'est
 *  rappelé que de temps en temps) ; une source qui échoue n'empêche pas les autres. */
export async function filDe(niche: Niche): Promise<{ entrees: Entree[]; echecs: string[] }> {
  const echecs: string[] = [];
  const sources: Source[] = [];
  await Promise.all([
    ...niche.chaines.map(async (c) => {
      try { sources.push({ etiquette: c.titre, videos: (await analyzeChannel({ kind: "channelId", id: c.id }, c.id)).videos }); }
      catch { echecs.push(c.titre); }
    }),
    ...niche.mots.map(async (m) => {
      try { sources.push({ etiquette: `« ${m} »`, videos: (await analyzeTopic(m, { periode: "7j", duree: "longues", langue: "fr" })).videos }); }
      catch (e) { if (!(e instanceof YouTubeError && e.status === 404)) echecs.push(`« ${m} »`); }
    }),
  ]);
  return { entrees: fusionner(sources, Date.now()), echecs };
}

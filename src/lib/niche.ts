import "server-only";
import { db } from "./db";
import { fusionner, nettoyerMots, sujetsDe, versChaine, CHAINES_MAX, type Entree, type Source } from "./fil";
import { analyzeTopic, resolveChannel, videosPourNiche } from "./youtube/analyze";
import { YouTubeError } from "./youtube/client";

// La niche de chaque personne (ses créateurs et ses sujets), gardée en base, et son fil : les vidéos qui explosent
// chez ses créateurs et sur ses sujets, de la plus virale à la moins virale.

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
  // Tout retiré : la niche est effacée, on repart de la recherche.
  if (!mots.length && !chaines.length) {
    db().prepare("DELETE FROM niche WHERE user = ?").run(uid);
    return { niche: { mots, chaines } };
  }
  db().prepare("INSERT OR REPLACE INTO niche (user, mots, chaines, at) VALUES (?, ?, ?, ?)").run(uid, JSON.stringify(mots), JSON.stringify(chaines), Date.now());
  return { niche: { mots, chaines } };
}

/** Le fil de la niche (voir fil.ts). Avec des créateurs, on ne cherche que dans LEURS chaînes : les sujets servent de
 *  filtre. Sans créateur, les sujets sont cherchés sur tout YouTube (vidéos longues en français des 30 derniers
 *  jours). Tout est en cache ; une source qui échoue n'empêche pas les autres. */
export async function filDe(niche: Niche): Promise<{ entrees: Entree[]; echecs: string[] }> {
  const echecs: string[] = [];
  const sources: Source[] = [];
  if (niche.chaines.length) {
    await Promise.all(niche.chaines.map(async (c) => {
      try {
        const videos = await videosPourNiche(c.id, niche.mots);
        if (!niche.mots.length) { sources.push({ etiquette: c.titre, videos }); return; }
        // Chaque vidéo porte le sujet dont elle parle.
        for (const m of niche.mots) sources.push({ etiquette: `« ${m} »`, videos: videos.filter((v) => sujetsDe(v, [m]).length) });
      } catch { echecs.push(c.titre); }
    }));
  } else {
    await Promise.all(niche.mots.map(async (m) => {
      try { sources.push({ etiquette: `« ${m} »`, videos: (await analyzeTopic(m, { periode: "30j", duree: "longues", langue: "fr" })).videos }); }
      catch (e) { if (!(e instanceof YouTubeError && e.status === 404)) echecs.push(`« ${m} »`); }
    }));
  }
  return { entrees: fusionner(sources), echecs };
}

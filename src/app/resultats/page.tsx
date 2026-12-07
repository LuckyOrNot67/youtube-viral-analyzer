"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Flame, Loader2 } from "lucide-react";
import { fmtAge, fmtDur, fmtNum, punch, ScoreBadge } from "@/components/bits";
import { BarreNiche, type Niche } from "@/components/BarreNiche";
import type { ScoredVideo } from "@/lib/types";
import { siDeconnecte } from "@/components/session";

// Les résultats : les vidéos qui cartonnent dans la niche, de la plus virale à la moins, avec la barre en haut pour la
// changer à tout moment. Tout retirer ramène à la recherche. Une vidéo s'ouvre pour la sortir en Short.

type Entree = { video: ScoredVideo; sources: string[] };

export default function Resultats() {
  const router = useRouter();
  const [niche, setNiche] = useState<Niche | null | undefined>(undefined);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/niche").then((r) => r.json()).then((j) => setNiche(j.niche ?? null)).catch(() => setErr("Le serveur ne répond pas. Recharge la page."));
  }, []);
  const vide = niche === null || (niche !== undefined && !niche.mots.length && !niche.chaines.length);
  useEffect(() => { if (vide) router.replace("/"); }, [vide, router]);

  if (err) return <div className="notice bad" role="alert" style={{ marginTop: 16 }}>{err}</div>;
  if (!niche || vide) return <div className="col" style={{ gap: 12, paddingTop: 24 }}><div className="skeleton" style={{ height: 90 }} /><div className="skeleton" style={{ height: 260 }} /></div>;
  return <Fil niche={niche} onChange={setNiche} />;
}

/** Les vidéos qui cartonnent dans la niche, de la plus virale à la moins. */
function Fil({ niche, onChange }: { niche: Niche; onChange: (n: Niche) => void }) {
  const [fil, setFil] = useState<{ entrees: Entree[]; echecs: string[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    // La niche a changé pendant le chargement : la réponse de l'ancienne est ignorée.
    let actuel = true;
    setFil(null); setErr(null);
    fetch("/api/fil").then(siDeconnecte).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error ?? "Erreur."); if (actuel) setFil(j); }).catch((e) => { if (actuel) setErr(e.message); });
    return () => { actuel = false; };
  }, [niche]);

  const createurs = niche.chaines.length > 0, filtre = createurs && niche.mots.length > 0;
  const portee = filtre ? `Leurs vidéos qui parlent de ${niche.mots.map((m) => `« ${m} »`).join(", ")}, toutes dates confondues.`
    : createurs ? "Leurs vidéos de la dernière année." : "Les vidéos en français des 30 derniers jours qui en parlent.";

  return (
    <section className="col" style={{ gap: 18, paddingTop: 16 }}>
      <div className="col" style={{ gap: 12 }}>
        <h1 className="h h-l">Ce qui <span className="it acc">cartonne.</span></h1>
        <BarreNiche initiale={niche} onOk={onChange} auto />
        <p className="small">{portee} Classées par score de viralité : vues par jour depuis la sortie, comparées aux vidéos habituelles de la chaîne.</p>
      </div>

      {err && <div className="notice bad" role="alert">{err}</div>}
      {!fil && !err && (
        <>
          <span className="row small" style={{ gap: 8 }}><Loader2 size={15} className="spin" /> On cherche ce qui cartonne…</span>
          <div className="grid-v">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton" style={{ aspectRatio: "16/9" }} />)}</div>
        </>
      )}
      {fil && fil.echecs.length > 0 && <p className="small">Pas de réponse de YouTube pour {fil.echecs.join(", ")} : réessaie dans un moment.</p>}
      {fil && !fil.entrees.length && (
        <div className="panel">
          <b className="panel-t">{filtre ? "Aucune de leurs vidéos n'en parle" : "Rien pour l'instant"}</b>
          <p className="small">{filtre ? "Retire un sujet pour voir toutes leurs vidéos, ou ajoute d'autres créateurs." : "Ajoute d'autres créateurs ou d'autres sujets."}</p>
        </div>
      )}
      {fil && fil.entrees.length > 0 && (
        <div className="grid-v">
          {fil.entrees.map(({ video: v, sources }, i) => (
            <Link key={v.id} href={`/video/${v.id}`} className="gcard">
              <div className="thumb">
                {v.thumb && <img referrerPolicy="no-referrer" src={v.thumb} alt="" loading="lazy" />}
                <span className="rk">#{i + 1}</span>
                <span className="stick"><ScoreBadge score={v.s.score} /></span>
                <span className="dur">{fmtDur(v.duration)}</span>
              </div>
              <span className="vtitle">{v.title}</span>
              <span className="small">{v.channelTitle} · {fmtNum(v.views)} vues · {fmtAge(v.s.ageJours)}</span>
              <span className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="punch-mini"><Flame size={13} /> {punch(v.s)}</span>
                {sources.filter((x) => x.startsWith("«")).map((x) => <span key={x} className="source-mini">{x}</span>)}
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

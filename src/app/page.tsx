"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Flame, Loader2, Pencil } from "lucide-react";
import { fmtAge, fmtDur, fmtNum, punch, ScoreBadge } from "@/components/bits";
import { BarreNiche, type Niche } from "@/components/BarreNiche";
import type { ScoredVideo } from "@/lib/types";

// L'accueil, la seule fonctionnalité de l'app : ce qui perce en ce moment dans ta niche. La première fois, on choisit
// sa niche (des mots-clés et/ou des influenceurs) ; ensuite, leurs vidéos récentes arrivent de la plus virale à la
// moins. Une vidéo s'ouvre pour la sortir en Short.

type Entree = { video: ScoredVideo; sources: string[] };

export default function Accueil() {
  const [niche, setNiche] = useState<Niche | null | undefined>(undefined);
  const [edition, setEdition] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/niche").then((r) => r.json()).then((j) => setNiche(j.niche ?? null)).catch(() => setErr("Le serveur ne répond pas. Recharge la page."));
  }, []);

  if (err) return <div className="notice bad" role="alert" style={{ marginTop: 16 }}>{err}</div>;
  if (niche === undefined) return <div className="col" style={{ gap: 12, paddingTop: 24 }}><div className="skeleton" style={{ height: 90 }} /><div className="skeleton" style={{ height: 260 }} /></div>;

  if (!niche || edition) {
    return (
      <section className="hero accueil">
        <h1 className="h h-xl">Ce qui perce dans <span className="it">ta niche.</span></h1>
        <p className="sub">Tape un sujet ou le nom d&apos;un créateur. On te montre les vidéos qui explosent en ce moment, et tu les sors en Short.</p>
        <BarreNiche initiale={niche} onAnnuler={niche ? () => setEdition(false) : undefined} onOk={(n) => { setNiche(n); setEdition(false); }} />
      </section>
    );
  }
  return <Fil niche={niche} onModifier={() => setEdition(true)} />;
}

/** Ce qui perce en ce moment dans la niche : les vidéos longues récentes, de la plus virale à la moins. */
function Fil({ niche, onModifier }: { niche: Niche; onModifier: () => void }) {
  const [fil, setFil] = useState<{ entrees: Entree[]; echecs: string[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setFil(null); setErr(null);
    fetch("/api/fil").then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error ?? "Erreur."); setFil(j); }).catch((e) => setErr(e.message));
  }, [niche]);

  return (
    <section className="col" style={{ gap: 18, paddingTop: 16 }}>
      <div className="col" style={{ gap: 10 }}>
        <h1 className="h h-l">Ce qui perce <span className="it acc">en ce moment</span></h1>
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          {niche.chaines.map((c) => (
            <span key={c.id} className="chip sm">{c.avatar && <img src={c.avatar} alt="" referrerPolicy="no-referrer" className="chip-avatar" />}{c.titre}</span>
          ))}
          {niche.mots.map((m) => <span key={m} className="chip sm">« {m} »</span>)}
          <button className="chip sm" onClick={onModifier}><Pencil size={13} /> Modifier ma niche</button>
        </div>
        <p className="small">Leurs vidéos de moins de 30 jours, classées par score de viralité : vues par jour depuis la sortie, comparées aux vidéos habituelles de la chaîne.</p>
      </div>

      {err && <div className="notice bad" role="alert">{err}</div>}
      {!fil && !err && (
        <>
          <span className="row small" style={{ gap: 8 }}><Loader2 size={15} className="spin" /> On regarde ce qui sort dans ta niche…</span>
          <div className="grid-v">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton" style={{ aspectRatio: "16/9" }} />)}</div>
        </>
      )}
      {fil && fil.echecs.length > 0 && <p className="small">Pas de réponse de YouTube pour {fil.echecs.join(", ")} : réessaie dans un moment.</p>}
      {fil && !fil.entrees.length && <div className="panel"><b className="panel-t">Rien de récent dans ta niche</b><p className="small">Aucune vidéo longue de moins de 30 jours. Ajoute d&apos;autres mots-clés ou d&apos;autres influenceurs.</p></div>}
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

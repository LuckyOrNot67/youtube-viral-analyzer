"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Flame, Loader2, Pencil, X } from "lucide-react";
import { fmtAge, fmtDur, fmtNum, punch, ScoreBadge } from "@/components/bits";
import type { ScoredVideo } from "@/lib/types";

// L'accueil, la seule fonctionnalité de l'app : ce qui perce en ce moment dans ta niche. La première fois, on choisit
// sa niche (des mots-clés et/ou des influenceurs) ; ensuite, leurs vidéos récentes arrivent de la plus virale à la
// moins. Une vidéo s'ouvre pour la sortir en Short.

type ChaineSuivie = { id: string; titre: string; avatar: string | null; handle: string | null };
type Niche = { mots: string[]; chaines: ChaineSuivie[] };
type Entree = { video: ScoredVideo; sources: string[] };
type Erreur = { saisie: string; raison: string };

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
      <section className="hero">
        <h1 className="h h-xl">{niche ? <>Ta <span className="it">niche.</span></> : <>Ce qui perce dans <span className="it">ta niche.</span></>}</h1>
        <p className="sub" style={{ maxWidth: "46ch" }}>Quelques mots-clés, tes influenceurs. On te montre leurs vidéos qui explosent en ce moment, et tu les sors en Short.</p>
        <NicheForm initiale={niche} onAnnuler={niche ? () => setEdition(false) : undefined} onOk={(n) => { setNiche(n); setEdition(false); }} />
      </section>
    );
  }
  return <Fil niche={niche} onModifier={() => setEdition(true)} />;
}

/** Les mots-clés et les influenceurs, ajoutés un par un (Entrée ou virgule), retirés d'un clic. */
function NicheForm({ initiale, onOk, onAnnuler }: { initiale: Niche | null; onOk: (n: Niche) => void; onAnnuler?: () => void }) {
  const [mots, setMots] = useState<string[]>(initiale?.mots ?? []);
  const [chaines, setChaines] = useState<string[]>(initiale?.chaines.map((c) => c.handle ?? c.id) ?? []);
  const [envoi, setEnvoi] = useState(false);
  const [erreurs, setErreurs] = useState<Erreur[]>([]);
  const brouillons = useRef<{ mots: string; chaines: string }>({ mots: "", chaines: "" });

  const enregistrer = async (e: React.FormEvent) => {
    e.preventDefault();
    // Ce qui est encore tapé dans un champ compte aussi.
    const m = [...mots, ...brouillons.current.mots.split(",")].map((x) => x.trim()).filter(Boolean);
    const c = [...chaines, ...brouillons.current.chaines.split(",")].map((x) => x.trim()).filter(Boolean);
    setEnvoi(true); setErreurs([]);
    try {
      const r = await fetch("/api/niche", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mots: m, chaines: c }) });
      const j = await r.json();
      if (j.niche) onOk(j.niche);
      else setErreurs(j.erreurs ?? [{ saisie: "", raison: j.error ?? "Erreur." }]);
    } catch {
      setErreurs([{ saisie: "", raison: "Le serveur ne répond pas. Réessaie." }]);
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <form className="panel niche-form" onSubmit={enregistrer}>
      <ChampChips id="mots" label="Mots-clés" aide="Ce dont parle ta niche : minecraft, storytime, musculation…" valeurs={mots} onChange={setMots} max={5}
        placeholder="Ajoute un mot-clé, puis Entrée" onBrouillon={(t) => { brouillons.current.mots = t; }} erreurs={[]} />
      <ChampChips id="chaines" label="Influenceurs" aide="Leur @ ou le lien de leur chaîne YouTube : @squeezie, youtube.com/@amixem…" valeurs={chaines} onChange={setChaines} max={10}
        placeholder="Ajoute une chaîne, puis Entrée" onBrouillon={(t) => { brouillons.current.chaines = t; }} erreurs={erreurs.filter((x) => x.saisie)} />
      {erreurs.filter((x) => !x.saisie).map((x) => <div key={x.raison} className="notice bad" role="alert">{x.raison}</div>)}
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <button className="btn lime arrowed" style={{ flex: "1 1 240px" }} disabled={envoi}>
          <span>{envoi ? <><Loader2 size={17} className="spin" /> On retrouve tes chaînes…</> : "Voir ce qui perce"}</span>
          <span className="arrow"><ArrowUpRight size={18} strokeWidth={2.4} /></span>
        </button>
        {onAnnuler && <button type="button" className="btn ghost sm" onClick={onAnnuler}>Annuler</button>}
      </div>
    </form>
  );
}

function ChampChips({ id, label, aide, valeurs, onChange, max, placeholder, onBrouillon, erreurs }: {
  id: string; label: string; aide: string; valeurs: string[]; onChange: (v: string[]) => void; max: number; placeholder: string;
  onBrouillon: (t: string) => void; erreurs: Erreur[];
}) {
  const [texte, setTexte] = useState("");
  const ajouter = (brut: string) => {
    const nouveaux = brut.split(",").map((x) => x.trim()).filter(Boolean).filter((x) => !valeurs.some((v) => v.toLowerCase() === x.toLowerCase()));
    if (nouveaux.length) onChange([...valeurs, ...nouveaux].slice(0, max));
    setTexte(""); onBrouillon("");
  };
  return (
    <div className="col" style={{ gap: 8 }}>
      <label htmlFor={id} className="col" style={{ gap: 2 }}><b className="champ-label">{label}</b><span className="small">{aide}</span></label>
      <div className="champ-chips">
        {valeurs.map((v) => {
          const e = erreurs.find((x) => x.saisie === v);
          return (
            <span key={v} className={`chip sm${e ? " erreur" : ""}`} title={e?.raison}>
              {v}<button type="button" aria-label={`Retirer ${v}`} onClick={() => onChange(valeurs.filter((x) => x !== v))}><X size={13} /></button>
            </span>
          );
        })}
        {valeurs.length < max && (
          <input id={id} value={texte} placeholder={valeurs.length ? "" : placeholder} autoComplete="off" enterKeyHint="done"
            onChange={(e) => { setTexte(e.target.value); onBrouillon(e.target.value); if (e.target.value.endsWith(",")) ajouter(e.target.value); }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && texte.trim()) { e.preventDefault(); ajouter(texte); }
              if (e.key === "Backspace" && !texte && valeurs.length) onChange(valeurs.slice(0, -1));
            }} />
        )}
      </div>
      {erreurs.map((x) => <p key={x.saisie} className="error-text" role="alert">« {x.saisie} » : {x.raison}</p>)}
    </div>
  );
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

"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Play, Scissors } from "lucide-react";
import { fmtAge, fmtDur, fmtNum, fmtScore } from "@/components/bits";
import type { Channel, ScoredVideo } from "@/lib/types";
import { siDeconnecte } from "@/components/session";

// Page d'une vidéo : en un coup d'œil, la vidéo en petit (elle se lance d'un clic), son titre, ses vues, son score de
// viralité, et « Trouver les Shorts », qui ouvre la page des Shorts (shorts/page.tsx). Tout tient dans un écran.

type Detail = { video: ScoredVideo; channel: Channel };

async function api<T>(url: string): Promise<T> {
  const r = siDeconnecte(await fetch(url));
  const j = await r.json().catch(() => ({ error: "Réponse illisible." }));
  if (!r.ok) throw new Error(j.error ?? "Erreur.");
  return j as T;
}

export default function VideoPage() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [joue, setJoue] = useState(false);

  useEffect(() => {
    api<Detail>(`/api/video/${id}`).then(setD).catch((e) => setErr(e.message));
  }, [id]);

  if (err) return <div className="col" style={{ gap: 12, paddingTop: 12 }}><Retour /><div className="notice bad" role="alert">{err}</div></div>;
  if (!d) return <div className="col" style={{ gap: 12, paddingTop: 12 }}><div className="skeleton" style={{ height: 220, borderRadius: 28 }} /><div className="skeleton" style={{ height: 240, borderRadius: 28 }} /></div>;

  const { video: v, channel } = d;
  const s = v.s;

  return (
    <div className="vp">
      <Retour />
      <article className="vp-carte">
        <div className="vp-media">
          {joue
            ? <div className="player petit"><iframe src={`https://www.youtube-nocookie.com/embed/${v.id}?rel=0&playsinline=1&autoplay=1`} title={v.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen /></div>
            : (
              <button type="button" className="vp-thumb" onClick={() => setJoue(true)} aria-label="Regarder la vidéo">
                <img referrerPolicy="no-referrer" src={`https://i.ytimg.com/vi/${v.id}/maxresdefault.jpg`} alt=""
                  onError={(e) => { const i = e.currentTarget; if (!i.src.includes("hqdefault")) i.src = `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`; }} />
                <span className="vp-play" aria-hidden><Play size={22} fill="currentColor" /></span>
                <span className="vp-dur">{fmtDur(v.duration)}</span>
              </button>
            )}
        </div>
        <div className="vp-infos">
          <span className="vp-chaine">
            {channel.avatar && <img referrerPolicy="no-referrer" src={channel.avatar} alt="" />}
            {channel.title}
          </span>
          <h1 className="vp-title">{v.title}</h1>
          {!s.isShort && (
            <div className="vp-action">
              <Link href={`/video/${v.id}/shorts`} className="btn lime vp-go"><Scissors size={18} /> Trouver les Shorts</Link>
              <p>L&apos;IA garde les meilleurs passages. Tu choisis vertical ou horizontal, puis tu télécharges.</p>
            </div>
          )}
        </div>
      </article>

      <div className="vp-chiffres">
        <div className="vp-c">
          <b>{fmtScore(s.score)}<small>/10</small></b>
          <span className="vp-jauge" aria-hidden><span style={{ width: `${Math.max(0, Math.min(10, s.score)) * 10}%` }} /></span>
          <span><L l="Score de viralité" c="Score" /></span>
        </div>
        {s.base.ratio !== null && s.base.ratio >= 1.5
          ? <div className="vp-c"><b>{s.base.ratio >= 10 ? Math.round(s.base.ratio) : fmtScore(s.base.ratio)}×</b><span><L l="plus de vues que d'habitude" c="vs d'habitude" /></span></div>
          : <div className="vp-c"><b>{fmtNum(s.vuesParJour)}</b><span>vues par jour</span></div>}
        <div className="vp-c"><b>{fmtNum(v.views)}</b><span>vues</span></div>
        <div className="vp-c"><b>{fmtAge(s.ageJours).replace(/^il y a /, "")}</b><span><L l="depuis la sortie" c="en ligne" /></span></div>
      </div>
      <details className="more vp-detail">
        <summary>Comment ce score est calculé</summary>
        <div className="card col" style={{ gap: 10, marginTop: 8 }}>
          {(s.points ?? []).map((p) => <Crit key={p.critere} label={p.critere} detail={p.detail} pts={p.points} />)}
          <div className="crit total"><span>Total</span><span className="dim">{s.totalPoints !== undefined ? `${fmtScore(s.totalPoints)} points, ramenés à une note sur 10` : ""}</span><span className="p">{fmtScore(s.score)}/10</span></div>
        </div>
      </details>

      {s.isShort && <div className="panel"><b className="panel-t">C&apos;est déjà un Short</b><p className="small">Cette vidéo est déjà au format court : il n&apos;y a rien à en sortir.</p></div>}
    </div>
  );
}

/** Une légende de chiffre : longue sur PC, courte sur téléphone. */
function L({ l, c }: { l: string; c: string }) {
  return <><span className="lg-l">{l}</span><span className="lg-c">{c}</span></>;
}

function Retour() {
  return <Link href="/resultats" className="row small" style={{ gap: 6, alignSelf: "flex-start" }}><ArrowLeft size={15} /> Résultats</Link>;
}

/** Une ligne du barème : le critère, ce qui a été mesuré, et les points gagnés ou perdus. */
function Crit({ label, detail, pts }: { label: string; detail: string; pts: number }) {
  return (
    <div className="crit">
      <span>{label}</span>
      <span className="dim">{detail}</span>
      <span className={`p${pts > 0 ? " plus" : pts < 0 ? " moins" : ""}`}>{pts > 0 ? "+" : pts < 0 ? "−" : ""}{fmtScore(Math.abs(pts))}</span>
    </div>
  );
}

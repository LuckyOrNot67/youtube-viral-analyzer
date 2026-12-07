"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowLeft, Loader2, Play, Scissors, X } from "lucide-react";
import { fmtAge, fmtDur, fmtNum, fmtScore } from "@/components/bits";
import { ChoixRendu, Tuile, type Rendu } from "@/components/atelier";
import type { Channel, Extrait, MomentCite, ScoredVideo } from "@/lib/types";

// Page d'une vidéo : en un coup d'œil, la vidéo en petit (elle se lance d'un clic), son titre, ses vues, son score de
// viralité ; puis « Trouver les Shorts ». L'IA trouve les meilleurs passages ; « Créer le Short » demande vertical ou
// horizontal, fait le montage dans la tuile, et donne la vidéo à télécharger. Regarder un passage l'ouvre dans une
// fenêtre par-dessus la page.

type Detail = { video: ScoredVideo; channel: Channel };
type ExtraitsRes = { extraits: Extrait[]; moments: MomentCite[]; source: "gemini" | "commentaires"; avertissement: string | null; formule: { nom: string; shortsParVideo: number }; expireLe: number };
type Etape = "commentaires" | "video" | "notes";
const ETAPES: { id: Etape; label: string }[] = [
  { id: "commentaires", label: "Lecture des commentaires" },
  { id: "video", label: "L'IA regarde la vidéo" },
  { id: "notes", label: "Notation des passages" },
];
// Chaque couverture montre une autre partie de l'image, pour que les tuiles ne se ressemblent pas toutes.
const DECALAGES = [50, 22, 78, 35, 65, 10, 90];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const j = await r.json().catch(() => ({ error: "Réponse illisible." }));
  if (!r.ok) throw new Error(j.error ?? "Erreur.");
  return j as T;
}

/** Gemini saturé : le serveur réessaie tout seul, l'écran propose d'être prévenu par email. */
class Surcharge extends Error {
  constructor(readonly email: boolean) { super("Gemini est surchargé."); }
}

/** Lit une réponse envoyée ligne par ligne (une ligne JSON par étape), jusqu'au résultat. */
async function flux<T>(url: string, onLigne: (m: { etape?: Etape }) => void = () => {}): Promise<T> {
  const r = await fetch(url, { method: "POST" });
  if (!r.ok || !r.body) throw new Error((await r.json().catch(() => ({}))).error ?? "Le serveur ne répond pas. Réessaie.");
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const l of lines.filter(Boolean)) {
      const m = JSON.parse(l) as { etape?: Etape; resultat?: T; error?: string; surcharge?: boolean; email?: boolean };
      if (m.surcharge) throw new Surcharge(Boolean(m.email));
      if (m.error) throw new Error(m.error);
      if (m.resultat) return m.resultat;
      onLigne(m);
    }
  }
  throw new Error("La réponse s'est arrêtée en route. Réessaie.");
}

export default function VideoPage() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [apercu, setApercu] = useState<{ start: number; end: number } | null>(null);
  const [joue, setJoue] = useState(false);
  // « Trouver les Shorts » est à côté du titre ; la recherche et ses résultats s'affichent plus bas.
  const [lance, setLance] = useState(0);
  const [etatShorts, setEtatShorts] = useState<EtatShorts>("idle");

  useEffect(() => {
    api<Detail>(`/api/video/${id}`).then(setD).catch((e) => setErr(e.message));
  }, [id]);

  if (err) return <div className="col" style={{ gap: 12, paddingTop: 12 }}><Retour /><div className="notice bad" role="alert">{err}</div></div>;
  if (!d) return <div className="col" style={{ gap: 12, paddingTop: 12 }}><div className="skeleton" style={{ height: 220, borderRadius: 28 }} /><div className="skeleton" style={{ height: 240, borderRadius: 28 }} /></div>;

  const { video: v, channel } = d;
  const s = v.s;

  return (
    <div className="vp">
      {apercu && <Apercu videoId={v.id} titre={v.title} {...apercu} onClose={() => setApercu(null)} />}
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
              <button className="btn lime vp-go" disabled={etatShorts === "load"}
                onClick={() => etatShorts === "done" ? document.getElementById("shorts")?.scrollIntoView({ behavior: "smooth" }) : setLance((x) => x + 1)}>
                {etatShorts === "load" ? <><Loader2 size={18} className="spin" /> L&apos;IA regarde la vidéo…</>
                  : etatShorts === "done" ? <>Voir les Shorts trouvés <ArrowDown size={18} /></>
                  : <><Scissors size={18} /> Trouver les Shorts</>}
              </button>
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

      {s.isShort
        ? <div className="panel"><b className="panel-t">C&apos;est déjà un Short</b><p className="small">Cette vidéo est déjà au format court : il n&apos;y a rien à en sortir.</p></div>
        : <Shorts video={v} lance={lance} onEtat={setEtatShorts} onVoir={(start, end) => setApercu({ start, end })} />}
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

/** Un passage, lu dans une fenêtre par-dessus la page : on le regarde sans perdre sa place. Échap ou un clic à côté
 *  la ferme. */
function Apercu({ videoId, titre, start, end, onClose }: { videoId: string; titre: string; start: number; end: number; onClose: () => void }) {
  useEffect(() => {
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", touche);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", touche); document.body.style.overflow = ""; };
  }, [onClose]);
  return (
    <div className="apercu" role="dialog" aria-modal="true" aria-label={`Passage à ${fmtDur(start)}`} onClick={onClose}>
      <div className="apercu-in" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span className="small" style={{ color: "#fff" }}>Passage {fmtDur(start)} → {fmtDur(end)}</span>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer" autoFocus><X size={18} /></button>
        </div>
        <div className="player">
          <iframe src={`https://www.youtube-nocookie.com/embed/${videoId}?rel=0&playsinline=1&autoplay=1&start=${start}&end=${end}`} title={titre} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        </div>
      </div>
    </div>
  );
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

/** Gemini surchargé : on explique, le serveur réessaie, l'écran vérifie seul toutes les 30 s et affiche le résultat
 *  dès qu'il est prêt. Le champ email n'apparaît que si l'envoi d'emails est branché. */
function SurchargeCarte({ videoId, email: avecEmail, onRetry }: { videoId: string; email: boolean; onRetry: (discret: boolean) => void }) {
  useEffect(() => { const t = setInterval(() => onRetry(true), 30_000); return () => clearInterval(t); }, [onRetry]);
  const [email, setEmail] = useState("");
  const [etat, setEtat] = useState<"" | "envoi" | "ok" | "pret">("");
  const [err, setErr] = useState<string | null>(null);
  const envoyer = (e: React.FormEvent) => {
    e.preventDefault(); setEtat("envoi"); setErr(null);
    api<{ ok?: boolean; pret?: boolean }>(`/api/video/${videoId}/prevenir`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) })
      .then((r) => setEtat(r.pret ? "pret" : "ok")).catch((x) => { setErr(x.message); setEtat(""); });
  };
  return (
    <div className="panel" role="status">
      <span className="stk pink">L&apos;IA est très demandée</span>
      <b className="panel-t">Gemini est surchargé en ce moment.</b>
      <p className="small">Ça se débloque en général en 2 à 3 minutes. On réessaie tout seul, et au plus tard dans 6 minutes on passe sur une IA plus puissante. Reste sur cette page : le résultat s&apos;affiche dès qu&apos;il est prêt. Rien n&apos;est décompté de ta formule avant.</p>
      {!avecEmail ? null : etat === "ok" ? <div className="notice">C&apos;est noté : on t&apos;écrit à {email} dès que c&apos;est prêt.</div>
        : etat === "pret" ? <div className="notice">C&apos;est déjà prêt : clique sur « Réessayer ».</div>
        : (
          <form className="row" style={{ gap: 8, flexWrap: "wrap" }} onSubmit={envoyer}>
            <input id="prevenir" type="email" required placeholder="ton@email.fr" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Ton email" className="input" style={{ flex: "1 1 200px" }} />
            <button className="btn lime sm" disabled={etat === "envoi"}>Préviens-moi</button>
          </form>
        )}
      {err && <div className="notice bad" role="alert">{err}</div>}
      <span className="row small" style={{ gap: 8 }}><Loader2 size={14} className="spin" /> On vérifie toutes les 30 secondes…</span>
    </div>
  );
}

/** `couverture` : le texte affiché sur la couverture ; `legende` : la description et les hashtags à poster. */
type Passage = { start: number; end: number; couverture: string; titre: string; legende: string | null; note: number | null };

/** « Sortir en Short » : l'IA trouve les passages, chaque « Créer le Short » demande vertical ou horizontal. */
type EtatShorts = "idle" | "load" | "done";

function Shorts({ video, lance, onEtat, onVoir }: { video: ScoredVideo; lance: number; onEtat: (e: EtatShorts) => void; onVoir: (start: number, end: number) => void }) {
  const [state, setState] = useState<EtatShorts>("idle");
  const [res, setRes] = useState<ExtraitsRes | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [t0, setT0] = useState(0);
  const [etape, setEtape] = useState<Etape | null>(null);
  const [surcharge, setSurcharge] = useState<Surcharge | null>(null);
  const [vu, setVu] = useState<number | null>(null);
  // Le passage dont on demande le rendu, et les Shorts lancés (avec leur rendu).
  const [aChoisir, setAChoisir] = useState<number | null>(null);
  const [crees, setCrees] = useState<Record<number, Rendu>>({});

  // `discret` : vérification en arrière-plan pendant que Gemini est surchargé, sans repasser par l'écran d'attente.
  const run = useCallback(async (discret = false) => {
    if (!discret) { setState("load"); setErr(null); setT0(Date.now()); setEtape(null); setSurcharge(null); }
    try {
      const r = await flux<ExtraitsRes>(`/api/video/${video.id}/extraits`, (m) => { if (m.etape) { setEtape(m.etape); setT0(Date.now()); } });
      setRes(r); setSurcharge(null); setState("done");
    } catch (e) {
      if (e instanceof Surcharge) setSurcharge(e); else if (!discret) setErr((e as Error).message);
      if (!discret) setState("idle");
    }
  }, [video.id]);

  useEffect(() => { onEtat(state); }, [state, onEtat]);
  // Un clic sur « Trouver les Shorts » (en haut) lance la recherche et descend jusqu'ici.
  useEffect(() => {
    if (!lance) return;
    run();
    requestAnimationFrame(() => document.getElementById("shorts")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [lance, run]);

  // Les passages de l'IA, sinon les moments cités dans les commentaires (45 s autour).
  const passages: Passage[] = res
    ? res.extraits.length
      ? res.extraits.map((x) => ({ start: x.start, end: x.end, couverture: x.hook ?? x.titre, titre: x.titre, note: x.scoreShorts,
          legende: x.description ? [x.description, (x.hashtags ?? []).join(" ")].filter(Boolean).join("\n\n") : null }))
      : res.moments.map((m) => ({ start: Math.max(0, m.t - 3), end: Math.min(video.duration, m.t + 42), couverture: m.exemples[0], titre: m.exemples[0], legende: null, note: null }))
    : [];

  return (
    <section id="shorts" className="col" style={{ gap: 16, scrollMarginTop: 16 }}>
      {aChoisir !== null && (
        <ChoixRendu videoId={video.id} onClose={() => setAChoisir(null)}
          onChoix={(r) => { setCrees({ ...crees, [aChoisir]: r }); setAChoisir(null); }} />
      )}
      {state !== "idle" && <h2 className="h h-m">{passages.length ? <>{passages.length} Shorts <span className="it acc">trouvés</span></> : <>Sortir en <span className="it acc">Short</span></>}</h2>}
      {surcharge && state === "idle" && <SurchargeCarte videoId={video.id} email={surcharge.email} onRetry={run} />}
      {state === "load" && (
        <ol className="panel col small" style={{ gap: 8, listStyle: "none", margin: 0 }} aria-live="polite">
          {ETAPES.map((e, i) => {
            const cur = ETAPES.findIndex((x) => x.id === etape);
            return i < cur
              ? <li key={e.id} className="row">✓ {e.label}</li>
              : i === cur ? <li key={e.id}><Waiting since={t0} label={`${e.label}…`} /></li>
              : <li key={e.id} className="row" style={{ opacity: 0.5 }}>{e.label}</li>;
          })}
        </ol>
      )}
      {err && <div className="notice bad" role="alert">{err}</div>}
      {res?.avertissement && <p className="small">{res.avertissement}</p>}
      {res && !passages.length && <p className="sub">Aucun passage trouvé.</p>}
      {passages.length > 0 && (
        <>
          <p className="small">{passages.length} passages, du meilleur au moins bon. Touche une couverture pour revoir le passage.{res?.source === "gemini" && ` Formule ${res.formule.nom} : ${res.formule.shortsParVideo} Shorts par vidéo.`}</p>
          <div className="tuiles">
            {passages.map((x, i) => (
              <Tuile key={`${x.start}-${x.end}`} videoId={video.id} decale={DECALAGES[i % DECALAGES.length]} actif={vu === i}
                onVoir={() => { setVu(i); onVoir(x.start, x.end); }}
                haut={<><span className="tc">{fmtDur(x.start)}</span>{x.note !== null && <span className="stk lime">{fmtScore(x.note)}<small>/10</small></span>}</>}
                titre={x.couverture} bas={<span className="tc">{fmtDur(x.end - x.start)}</span>}
                demande={crees[i] ? { start: x.start, end: x.end, titre: x.titre, legende: x.legende, rendu: crees[i] } : null}
                onCreer={() => setAChoisir(i)} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function Waiting({ since, label }: { since: number; label: string }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  const sec = Math.max(0, Math.round((Date.now() - since) / 1000));
  return <div className="row small" aria-live="polite"><Loader2 size={16} className="spin" /> {label} {sec > 2 ? `${sec} s` : ""}</div>;
}

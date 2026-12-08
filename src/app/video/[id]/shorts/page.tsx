"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Download, Loader2, Lock, Monitor, Play, RotateCcw, Scissors, Smartphone, X } from "lucide-react";
import { fmtDur, fmtScore } from "@/components/bits";
import { CopierLegende, useShort, type Demande, type Rendu } from "@/components/atelier";
import { Paywall, infosCompte } from "@/components/Paywall";
import type { Channel, Extrait, MomentCite, ScoredVideo } from "@/lib/types";
import { siDeconnecte } from "@/components/session";

// Les Shorts d'une vidéo, sur leur propre page, en quatre temps (rappelés à gauche sur ordinateur) :
//   1. la vidéo ; 2. le clip : l'extrait choisi se lit en grand, les autres sont dans la bande en dessous ;
//   3. le format (vertical ou horizontal), puis le montage, suivi en direct ;
//   4. le Short prêt (une image) : « Débloquer mon Short » ouvre les offres, puis le Short tourne au centre, à télécharger.

type Detail = { video: ScoredVideo; channel: Channel };
type ExtraitsRes = { extraits: Extrait[]; moments: MomentCite[]; source: "gemini" | "commentaires"; avertissement: string | null; formule: { nom: string; shortsParVideo: number }; expireLe: number };
type Etape = "commentaires" | "video" | "notes";
const ETAPES: { id: Etape; label: string }[] = [
  { id: "commentaires", label: "Lecture des commentaires" },
  { id: "video", label: "L'IA regarde la vidéo" },
  { id: "notes", label: "Notation des passages" },
];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = siDeconnecte(await fetch(url, init));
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
  const r = siDeconnecte(await fetch(url, { method: "POST" }));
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

/** `couverture` : l'accroche du passage ; `legende` : la description et les hashtags à poster. */
type Passage = { start: number; end: number; couverture: string; titre: string; legende: string | null; note: number | null };

/** 754 → « 12:34 ». */
const horo = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60);
  return (h ? `${h}:${String(m).padStart(2, "0")}` : String(m)) + ":" + String(x).padStart(2, "0");
};
const miniature = (id: string) => `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;
const repli = (id: string) => (e: React.SyntheticEvent<HTMLImageElement>) => {
  const i = e.currentTarget; if (!i.src.includes("hqdefault")) i.src = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
};

export default function ShortsPage() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<Detail | null>(null);
  const [state, setState] = useState<"load" | "done" | "idle">("load");
  const [res, setRes] = useState<ExtraitsRes | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [t0, setT0] = useState(0);
  const [etape, setEtape] = useState<Etape | null>(null);
  const [surcharge, setSurcharge] = useState<Surcharge | null>(null);
  const [choisi, setChoisi] = useState(0);
  const [joue, setJoue] = useState(false);
  const [format, setFormat] = useState(false);
  const [cree, setCree] = useState<{ passage: Passage; demande: Demande } | null>(null);

  useEffect(() => { api<Detail>(`/api/video/${id}`).then(setD).catch(() => {}); }, [id]);

  // `discret` : vérification en arrière-plan pendant que Gemini est surchargé, sans repasser par l'écran d'attente.
  const run = useCallback(async (discret = false) => {
    if (!discret) { setState("load"); setErr(null); setT0(Date.now()); setEtape(null); setSurcharge(null); }
    try {
      const r = await flux<ExtraitsRes>(`/api/video/${id}/extraits`, (m) => { if (m.etape) { setEtape(m.etape); setT0(Date.now()); } });
      setRes(r); setSurcharge(null); setState("done");
    } catch (e) {
      if (e instanceof Surcharge) setSurcharge(e); else if (!discret) setErr((e as Error).message);
      if (!discret) setState("idle");
    }
  }, [id]);
  useEffect(() => { run(); }, [run]);

  const duree = d?.video.duration ?? Infinity;
  // Les passages de l'IA, du plus viral au moins viral ; sinon les moments cités dans les commentaires (45 s autour).
  const passages: Passage[] = !res ? [] : res.extraits.length
    ? res.extraits.map((x) => ({ start: x.start, end: x.end, couverture: x.hook ?? x.titre, titre: x.titre, note: x.scoreShorts,
        legende: x.description ? [x.description, (x.hashtags ?? []).join(" ")].filter(Boolean).join("\n\n") : null }))
      .sort((a, b) => (b.note ?? 0) - (a.note ?? 0))
    : res.moments.map((m) => ({ start: Math.max(0, m.t - 3), end: Math.min(duree, m.t + 42), couverture: m.exemples[0], titre: m.exemples[0], legende: null, note: null }));
  const p = passages[choisi] ?? null;
  const choisir = (i: number) => { setChoisi(i); setJoue(true); };
  const creer = (rendu: Rendu) => {
    if (!p) return;
    setFormat(false);
    setCree({ passage: p, demande: { start: p.start, end: p.end, titre: p.titre, rendu } });
    window.scrollTo(0, 0);
  };

  if (cree) return <Creation videoId={id} d={d} passage={cree.passage} demande={cree.demande} onAutre={() => { setCree(null); setJoue(false); }} />;

  return (
    <div className="cl">
      <Etapes cur={2} videoId={id} d={d} />
      <div className="cl-main">
        <div className="cl-tete">
          <Link href={`/video/${id}`} className="row small" style={{ gap: 6 }}><ArrowLeft size={15} /> La vidéo</Link>
          <h1 className="cl-titre">{passages.length ? <>Choisis ton <span className="it acc">clip.</span></> : <>On cherche les <span className="it acc">meilleurs passages.</span></>}</h1>
        </div>

        {surcharge && state === "idle" && <SurchargeCarte videoId={id} email={surcharge.email} onRetry={run} />}
        {err && <div className="notice bad" role="alert">{err} <button className="btn sm ghost" style={{ marginTop: 8 }} onClick={() => run()}>Réessayer</button></div>}
        {res && !passages.length && <p className="sub">Aucun passage trouvé dans cette vidéo.</p>}

        {(state === "load" || p) && (
          <div className="cl-ecran">
            {p
              ? <Extrait key={`${p.start}-${p.end}`} videoId={id} p={p} auto={joue} />
              : <img src={miniature(id)} onError={repli(id)} alt="" referrerPolicy="no-referrer" className="flou" />}
            {state === "load" && (
              <ol className="cl-attente" aria-live="polite">
                {ETAPES.map((e, i) => {
                  const cur = ETAPES.findIndex((x) => x.id === etape);
                  return i < cur
                    ? <li key={e.id} className="ok"><Check size={16} /> {e.label}</li>
                    : i === cur || (cur < 0 && i === 0) ? <li key={e.id}><Waiting since={t0} label={`${e.label}…`} /></li>
                    : <li key={e.id} className="plus-tard">{e.label}</li>;
                })}
              </ol>
            )}
            {p && (
              <span className="cl-ecran-haut">
                {p.note !== null && <span className="stk lime">{fmtScore(p.note)}<small>/10</small></span>}
                <span className="tc">{horo(p.start)} – {horo(p.end)}</span>
              </span>
            )}
          </div>
        )}

        {p && (
          <div className="cl-info">
            <div className="col" style={{ gap: 4, minWidth: 0 }}>
              <b className="cl-accroche">{p.couverture}</b>
              <span className="small">{fmtDur(p.end - p.start)} · de {horo(p.start)} à {horo(p.end)}{p.note !== null ? ` · score de viralité ${fmtScore(p.note)}/10` : ""}</span>
            </div>
            <button className="btn lime cl-creer" onClick={() => setFormat(true)}><Scissors size={18} /> Créer le Short</button>
          </div>
        )}

        {passages.length > 0 && (
          <div className="cl-bande" role="listbox" aria-label="Les clips de la vidéo">
            {passages.map((x, i) => (
              <button key={`${x.start}-${x.end}`} role="option" aria-selected={choisi === i} className={`cl-clip${choisi === i ? " on" : ""}`} onClick={() => choisir(i)}>
                <span className="cl-clip-img">
                  <img src={`https://i.ytimg.com/vi/${id}/hq${(i % 3) + 1}.jpg`} onError={repli(id)} alt="" referrerPolicy="no-referrer" />
                  {x.note !== null && <span className="stk lime">{fmtScore(x.note)}</span>}
                  <span className="tc">{fmtDur(x.end - x.start)}</span>
                </span>
                <span className="cl-clip-t">{x.couverture}</span>
                <span className="cl-clip-h">{horo(x.start)} – {horo(x.end)}</span>
              </button>
            ))}
          </div>
        )}
        {res?.avertissement && <p className="small">{res.avertissement}</p>}
      </div>
      {format && p && <ChoixFormatModal videoId={id} onChoix={creer} onClose={() => setFormat(false)} />}
    </div>
  );
}

/** Les quatre temps, rappelés à gauche (ordinateur). */
function Etapes({ cur, videoId, d }: { cur: 1 | 2 | 3 | 4; videoId: string; d: Detail | null }) {
  const noms = ["Vidéo", "Choisir le clip", "Format", "Télécharger"];
  return (
    <aside className="cl-etapes" aria-label="Étapes">
      <ol>
        {noms.map((n, i) => (
          <li key={n} className={i + 1 < cur ? "fait" : i + 1 === cur ? "en-cours" : ""}>
            <span className="cl-num">{i + 1 < cur ? <Check size={14} /> : i + 1}</span>
            <span>{n}</span>
          </li>
        ))}
      </ol>
      <Link href={`/video/${videoId}`} className="cl-source">
        <img src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`} alt="" referrerPolicy="no-referrer" />
        <span className="small">{d ? d.video.title : "La vidéo"}</span>
      </Link>
    </aside>
  );
}

/** Vertical ou horizontal, en grand, avant le montage. */
function ChoixFormatModal({ videoId, onChoix, onClose }: { videoId: string; onChoix: (r: Rendu) => void; onClose: () => void }) {
  const [r, setR] = useState<Rendu>("vertical");
  const image = `https://i.ytimg.com/vi/${videoId}/maxres2.jpg`;
  useEffect(() => {
    const t = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", t);
    return () => document.removeEventListener("keydown", t);
  }, [onClose]);
  return (
    <div className="apercu" role="dialog" aria-modal="true" aria-labelledby="fm-titre" onClick={onClose}>
      <div className="fm" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between", gap: 12 }}>
          <b id="fm-titre" className="fm-titre">Quel format ?</b>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={18} /></button>
        </div>
        <div className="fm-choix" role="radiogroup" aria-label="Format du Short">
          <button role="radio" aria-checked={r === "vertical"} className={`fm-opt${r === "vertical" ? " on" : ""}`} onClick={() => setR("vertical")}>
            <span className="fm-ecran v"><img src={image} alt="" referrerPolicy="no-referrer" /></span>
            <b><Smartphone size={16} /> Vertical</b>
            <span className="small">TikTok, Reels, Shorts. Le cadre suit celui qui parle.</span>
          </button>
          <button role="radio" aria-checked={r === "horizontal"} className={`fm-opt${r === "horizontal" ? " on" : ""}`} onClick={() => setR("horizontal")}>
            <span className="fm-ecran h"><img src={image} alt="" referrerPolicy="no-referrer" /></span>
            <b><Monitor size={16} /> Horizontal</b>
            <span className="small">L&apos;image entière, rien n&apos;est coupé.</span>
          </button>
        </div>
        <button className="btn lime fm-go" onClick={() => onChoix(r)}><Scissors size={18} /> Générer mon Short</button>
      </div>
    </div>
  );
}

/** L'extrait, lu depuis notre serveur (le lecteur YouTube demande parfois de se connecter). Il se prépare dès qu'il
 *  est choisi ; un clic le lance ou le met en pause. `auto` : lancé tout de suite (on vient de toucher le clip). */
function Extrait({ videoId, p, auto }: { videoId: string; p: Passage; auto: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [etat, setEtat] = useState<"charge" | "pause" | "lecture" | "erreur">("charge");
  const [msg, setMsg] = useState<string | null>(null);
  const src = `/api/video/${videoId}/apercu?start=${p.start}&end=${p.end}`;
  // Le lecteur ne dit pas pourquoi il échoue : on demande au serveur la raison exacte.
  const echec = () => {
    setEtat("erreur");
    fetch(src, { headers: { Range: "bytes=0-0" } }).then((r) => (r.ok ? null : r.json())).then((j) => setMsg(j?.error ?? null)).catch(() => {});
  };
  const basculer = () => { const v = ref.current; if (!v || etat === "charge" || etat === "erreur") return; if (v.paused) v.play().catch(() => {}); else v.pause(); };
  return (
    <>
      <video ref={ref} src={src} poster={miniature(videoId)} playsInline preload="auto" autoPlay={auto}
        onCanPlay={() => setEtat((e) => (e === "charge" ? (ref.current?.paused ? "pause" : "lecture") : e))}
        onPlay={() => setEtat("lecture")} onPause={() => setEtat("pause")} onEnded={() => setEtat("pause")} onError={echec}
        onClick={basculer} />
      {etat === "charge" && <span className="cl-charge"><Loader2 size={22} className="spin" /> Chargement de l&apos;extrait…</span>}
      {etat === "erreur" && <span className="cl-charge">{msg ?? "L'extrait ne se charge pas. Réessaie dans un instant."}</span>}
      {etat === "pause" && <button className="cl-play" onClick={basculer} aria-label="Lire l'extrait"><Play size={28} fill="currentColor" /></button>}
      {etat === "lecture" && <button className="cl-rejouer" onClick={() => { const v = ref.current; if (v) { v.currentTime = 0; v.play().catch(() => {}); } }} aria-label="Revoir depuis le début"><RotateCcw size={16} /></button>}
    </>
  );
}

/** Le montage du Short. Une courte préparation à l'écran, puis l'écran « prêt » tout de suite : le montage se
 *  termine en arrière-plan pendant qu'on lit la légende et qu'on débloque. */
const PREPARATION_MS = 3200;
type Suivi = ReturnType<typeof useShort>;

function Creation({ videoId, d, passage, demande, onAutre }: { videoId: string; d: Detail | null; passage: Passage; demande: Demande; onAutre: () => void }) {
  const suivi = useShort(videoId, demande);
  const [montre, setMontre] = useState(false);
  useEffect(() => { const t = setTimeout(() => setMontre(true), PREPARATION_MS); return () => clearTimeout(t); }, []);
  // Une erreur pendant la préparation reste affichée (on ne passe pas à l'écran « prêt »).
  const [echoue, setEchoue] = useState(false);
  useEffect(() => { if (suivi.erreur && !montre) setEchoue(true); }, [suivi.erreur, montre]);
  if (!echoue && (montre || suivi.job?.etat === "pret")) return <Pret suivi={suivi} videoId={videoId} d={d} passage={passage} demande={demande} onAutre={onAutre} />;
  return <Generation erreur={echoue ? suivi.erreur : null} rendu={demande.rendu} onAutre={onAutre} />;
}

/** La préparation : l'anneau se remplit et les étapes se cochent. */
function Generation({ erreur, rendu, onAutre }: { erreur: string | null; rendu: Rendu; onAutre: () => void }) {
  const [t0] = useState(() => Date.now());
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 80); return () => clearInterval(t); }, []);
  const x = Math.min(1, (Date.now() - t0) / PREPARATION_MS);
  const pct = Math.round((1 - Math.pow(1 - x, 2)) * 100);
  const etapes = [
    { label: "Récupération du passage", fin: 30 },
    { label: rendu === "vertical" ? "Cadrage vertical sur celui qui parle" : "Cadrage en 16:9", fin: 70 },
    { label: "Légende et finitions", fin: 100 },
  ];
  const R = 54, C = 2 * Math.PI * R;
  return (
    <div className="gen" role="status" aria-live="polite">
      {erreur ? (
        <>
          <b className="gen-titre">Le montage a échoué.</b>
          <p className="small" style={{ maxWidth: 420, textAlign: "center" }}>{erreur}</p>
          <button className="btn ghost" onClick={onAutre}><ArrowLeft size={16} /> Revenir aux clips</button>
        </>
      ) : (
        <>
          <div className="gen-anneau">
            <svg viewBox="0 0 128 128" aria-hidden>
              <circle cx="64" cy="64" r={R} className="fond" />
              <circle cx="64" cy="64" r={R} className="plein" strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} />
            </svg>
            <b>{pct}<small>%</small></b>
          </div>
          <b className="gen-titre">{pct >= 70 ? "Presque fini…" : "On prépare ton Short…"}</b>
          <ol className="gen-etapes">
            {etapes.map((e, i) => {
              const fait = pct >= e.fin, cours = !fait && (i === 0 || pct >= etapes[i - 1].fin);
              return (
                <li key={e.label} className={fait ? "fait" : cours ? "en-cours" : ""}>
                  <span className="gen-puce">{fait ? <Check size={14} /> : cours ? <Loader2 size={14} className="spin" /> : null}</span>
                  {e.label}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}

/** Le Short prêt : une image (celle du Short dès qu'il est monté, la miniature de la vidéo en attendant), d'où il
 *  vient, son score, sa légende, et « Débloquer mon Short » (les offres). Une fois débloqué : le Short au centre. */
function Pret({ suivi, videoId, d, passage, demande, onAutre }: { suivi: Suivi; videoId: string; d: Detail | null; passage: Passage; demande: Demande; onAutre: () => void }) {
  const [abonne, setAbonne] = useState<boolean | null>(null);
  const [paywall, setPaywall] = useState(false);
  const [debloque, setDebloque] = useState(false);
  const router = useRouter();
  useEffect(() => { infosCompte().then((i) => setAbonne(Boolean(i.compte?.formule))).catch(() => setAbonne(false)); }, []);
  const pret = suivi.job?.etat === "pret" && suivi.id;
  if (debloque) return <Reel suivi={suivi} videoId={videoId} passage={passage} demande={demande} onRetour={() => setDebloque(false)} />;
  return (
    <div className="cl">
      <Etapes cur={4} videoId={videoId} d={d} />
      {paywall && <Paywall derniereOffre titre="Débloque ton Short." onClose={() => setPaywall(false)} onAbonne={() => { setPaywall(false); setAbonne(true); setDebloque(true); window.scrollTo(0, 0); router.refresh(); }} />}
      <div className={`pr ${demande.rendu}`}>
        <div className="pr-infos">
          <button className="row small pr-retour" onClick={onAutre}><ArrowLeft size={15} /> Choisir un autre clip</button>
          <span className="pr-pret"><Check size={14} /> C&apos;est prêt</span>
          <h1 className="pr-titre">Ton Short est <span className="it acc">prêt.</span></h1>
          <div className="pr-source">
            <img src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`} alt="" referrerPolicy="no-referrer" />
            <div className="col" style={{ gap: 2, minWidth: 0 }}>
              <span className="pr-source-t">{d?.video.title ?? passage.titre}</span>
              <span className="small">{d ? `${d.channel.title} · ` : ""}{horo(passage.start)} – {horo(passage.end)}</span>
            </div>
            {passage.note !== null && <span className="stk lime pr-note">{fmtScore(passage.note)}<small>/10</small> viral</span>}
          </div>
          {passage.legende && (
            <div className="sf-legende">
              <div className="row" style={{ justifyContent: "space-between", gap: 8 }}><b>Légende à poster</b><CopierLegende texte={passage.legende} /></div>
              <p>{passage.legende}</p>
            </div>
          )}
          {suivi.erreur && <div className="notice bad" role="alert">{suivi.erreur} <button className="btn sm ghost" style={{ marginTop: 8 }} onClick={onAutre}>Revenir aux clips</button></div>}
          {abonne
            ? <button className="btn lime pr-go" onClick={() => setDebloque(true)}><Download size={19} /> Télécharger le Short</button>
            : <button className="btn lime pr-go" disabled={abonne === null} onClick={() => setPaywall(true)}><Lock size={18} /> Débloquer mon Short</button>}
          <span className="small pr-meta">{demande.rendu === "vertical" ? "Vertical 1080 × 1920" : "Horizontal 1920 × 1080"} · {fmtDur(passage.end - passage.start)} · qualité d&apos;origine</span>
        </div>
        <div className={`pr-media ${demande.rendu}`}>
          {pret
            ? <img src={`/api/short/${suivi.id}?image=1`} alt="Image du Short" />
            : <img src={miniature(videoId)} onError={repli(videoId)} alt="" referrerPolicy="no-referrer" />}
          {!abonne && <span className="pr-cadenas"><Lock size={22} /></span>}
        </div>
      </div>
    </div>
  );
}

/** Le Short débloqué, au centre de l'écran : il tourne, et on le télécharge d'un clic. Si le montage n'est pas tout à
 *  fait fini, un petit chargement sur la vidéo le temps qu'il arrive. */
function Reel({ suivi, videoId, passage, demande, onRetour }: { suivi: Suivi; videoId: string; passage: Passage; demande: Demande; onRetour: () => void }) {
  const pret = suivi.job?.etat === "pret" && suivi.id;
  const telecharger = () => {
    if (!pret) return;
    const a = document.createElement("a");
    a.href = `/api/short/${suivi.id}?fichier=1&telecharger=1`; a.download = "";
    document.body.appendChild(a); a.click(); a.remove();
  };
  return (
    <div className={`reel ${demande.rendu}`}>
      <button className="row small pr-retour reel-retour" onClick={onRetour}><ArrowLeft size={15} /> Retour</button>
      <div className={`reel-media ${demande.rendu}`}>
        {pret
          ? <video src={`/api/short/${suivi.id}?fichier=1`} autoPlay loop playsInline controls />
          : (
            <>
              <img src={miniature(videoId)} onError={repli(videoId)} alt="" referrerPolicy="no-referrer" />
              <span className="cl-charge">{suivi.erreur ?? <><Loader2 size={22} className="spin" /> Ton Short arrive…</>}</span>
            </>
          )}
      </div>
      <div className="reel-bas">
        <span className="pr-pret"><Check size={14} /> Débloqué</span>
        <b className="reel-titre">{passage.titre}</b>
        <button className="btn lime reel-go" disabled={!pret} onClick={telecharger}>
          {pret ? <><Download size={19} /> Télécharger le Short</> : <><Loader2 size={18} className="spin" /> Finalisation…</>}
        </button>
      </div>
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

function Waiting({ since, label }: { since: number; label: string }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  const sec = Math.max(0, Math.round((Date.now() - since) / 1000));
  return <span className="row" style={{ gap: 8 }}><Loader2 size={16} className="spin" /> {label} {sec > 2 ? `${sec} s` : ""}</span>;
}

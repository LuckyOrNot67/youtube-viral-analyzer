"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, Download, Loader2, Scissors, X } from "lucide-react";
import { fmtDur, fmtScore } from "@/components/bits";
import { Cover } from "@/components/Cover";
import { ChoixFormat, CopierLegende, useShort, type Demande, type Rendu } from "@/components/atelier";
import { Paywall, infosCompte } from "@/components/Paywall";
import type { Channel, Extrait, MomentCite, ScoredVideo } from "@/lib/types";
import { siDeconnecte } from "@/components/session";

// Les Shorts d'une vidéo, sur leur propre page (on revient à la vidéo d'un clic) :
//   1. l'IA trouve les passages ; on montre les 3 plus viraux (les autres sur demande) ;
//   2. on en choisit un, puis le format : vertical ou horizontal ;
//   3. « Créer le Short » : le montage se fait, puis le Short s'affiche avec sa légende et son score, prêt à
//      télécharger. Pas de texte par-dessus la vidéo.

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

/** Les Shorts montrés d'office : les plus viraux. */
const MONTRES = 3;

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

/** `couverture` : le texte affiché sur la couverture ; `legende` : la description et les hashtags à poster. */
type Passage = { start: number; end: number; couverture: string; titre: string; legende: string | null; note: number | null };

export default function ShortsPage() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<Detail | null>(null);
  const [state, setState] = useState<"load" | "done" | "idle">("load");
  const [res, setRes] = useState<ExtraitsRes | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [t0, setT0] = useState(0);
  const [etape, setEtape] = useState<Etape | null>(null);
  const [surcharge, setSurcharge] = useState<Surcharge | null>(null);
  // Le passage en lecture dans sa carte (un clic sur la carte le choisit et le lance).
  const [lecture, setLecture] = useState<number | null>(null);
  const [tous, setTous] = useState(false);
  const [choisi, setChoisi] = useState<number | null>(null);
  const [rendu, setRendu] = useState<Rendu | null>(null);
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
  const montres = tous ? passages : passages.slice(0, MONTRES);
  const p = choisi !== null ? passages[choisi] : null;

  if (cree) return <Fini videoId={id} passage={cree.passage} demande={cree.demande} onAutre={() => { setCree(null); window.scrollTo(0, 0); }} />;

  return (
    <div className="sp">
      <Link href={`/video/${id}`} className="row small" style={{ gap: 6, alignSelf: "flex-start" }}><ArrowLeft size={15} /> La vidéo</Link>
      <header className="sp-tete">
        <h1 className="h h-l">{passages.length ? <>Choisis ton <span className="it acc">Short.</span></> : <>Les <span className="it acc">Shorts</span> de la vidéo</>}</h1>
        {d && <p className="small sp-source">{d.channel.title} · {d.video.title}</p>}
      </header>

      {surcharge && state === "idle" && <SurchargeCarte videoId={id} email={surcharge.email} onRetry={run} />}
      {state === "load" && (
        <ol className="panel col sp-attente" aria-live="polite">
          {ETAPES.map((e, i) => {
            const cur = ETAPES.findIndex((x) => x.id === etape);
            return i < cur
              ? <li key={e.id} className="row">✓ {e.label}</li>
              : i === cur ? <li key={e.id}><Waiting since={t0} label={`${e.label}…`} /></li>
              : <li key={e.id} className="row" style={{ opacity: 0.5 }}>{e.label}</li>;
          })}
        </ol>
      )}
      {err && <div className="notice bad" role="alert">{err} <button className="btn sm ghost" style={{ marginTop: 8 }} onClick={() => run()}>Réessayer</button></div>}
      {res?.avertissement && <p className="small">{res.avertissement}</p>}
      {res && !passages.length && <p className="sub">Aucun passage trouvé dans cette vidéo.</p>}

      {passages.length > 0 && (
        <>
          <p className="small">Les {Math.min(MONTRES, passages.length)} passages les plus viraux de la vidéo, notés par l&apos;IA. Touche un Short pour voir l&apos;extrait et le choisir.</p>
          <div className="sp-grille">
            {montres.map((x, i) => (
              <div key={`${x.start}-${x.end}`} className={`sp-carte${choisi === i ? " on" : ""}`}>
                {lecture === i
                  ? (
                    <div className="sp-lecteur">
                      <iframe src={`https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1&autoplay=1&controls=0&modestbranding=1&start=${x.start}&end=${x.end}`} title={x.titre} allow="autoplay; encrypted-media" />
                      <Filigrane />
                      <span className="sp-lecteur-haut">
                        {x.note !== null && <span className="stk lime">{fmtScore(x.note)}<small>/10</small></span>}
                        <button className="sp-stop" onClick={() => setLecture(null)} aria-label="Arrêter la lecture"><X size={16} /></button>
                      </span>
                      <span className="sp-lecteur-bas">{x.couverture}</span>
                    </div>
                  )
                  : (
                    <Cover videoId={id} decale={DECALAGES[i % DECALAGES.length]} actif={choisi === i}
                      onClick={() => { setChoisi(i); setLecture(i); }}
                      haut={<>{x.note !== null && <span className="stk lime">{fmtScore(x.note)}<small>/10</small></span>}{choisi === i && <span className="sp-coche" aria-label="Choisi"><Check size={16} /></span>}</>}
                      titre={x.couverture} bas={<span className="tc">{fmtDur(x.end - x.start)}</span>} />
                  )}
                <span className="sp-sous small">{lecture === i ? "Extrait en lecture" : choisi === i ? "Choisi · touche pour revoir" : "Touche pour voir l'extrait"} · {fmtDur(x.end - x.start)}</span>
              </div>
            ))}
          </div>
          {!tous && passages.length > MONTRES && (
            <button className="btn ghost sm" style={{ alignSelf: "center" }} onClick={() => setTous(true)}>Voir les {passages.length - MONTRES} autres passages</button>
          )}
        </>
      )}

      {p && (
        <div className="sp-barre" role="region" aria-label="Créer le Short">
          <div className="sp-barre-in">
            <div className="sp-barre-t"><b>Format</b><span className="small">{p.titre}</span></div>
            <ChoixFormat videoId={id} valeur={rendu} onChoix={setRendu} />
            <button className="btn lime sp-creer" disabled={!rendu}
              onClick={() => { if (rendu) { setCree({ passage: p, demande: { start: p.start, end: p.end, titre: p.titre, rendu } }); window.scrollTo(0, 0); } }}>
              <Scissors size={18} /> {rendu ? "Créer le Short" : "Choisis un format"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** « ClipFirst » en travers de l'extrait : on le voit, mais une capture d'écran ne sert à rien. */
function Filigrane() {
  return <span className="filigrane" aria-hidden><span>ClipFirst</span><span>ClipFirst</span><span>ClipFirst</span></span>;
}

/** Le Short créé : la vidéo montée (sa création se suit dedans), sa légende à poster, son score, et le bouton pour
 *  la télécharger. */
function Fini({ videoId, passage, demande, onAutre }: { videoId: string; passage: Passage; demande: Demande; onAutre: () => void }) {
  const { id, job, erreur } = useShort(videoId, demande);
  const [abonne, setAbonne] = useState(false);
  const [paywall, setPaywall] = useState(false);
  // Change quand on s'abonne : le lecteur recharge la version sans filigrane.
  const [version, setVersion] = useState(0);
  useEffect(() => { infosCompte().then((i) => setAbonne(Boolean(i.compte?.formule))).catch(() => {}); }, []);
  const telecharger = () => {
    if (!id) return;
    const a = document.createElement("a");
    a.href = `/api/short/${id}?fichier=1&telecharger=1`; a.download = "";
    document.body.appendChild(a); a.click(); a.remove();
  };
  const pret = job?.etat === "pret" && id;
  const pct = Math.max(4, Math.round((job?.progression ?? 0) * 100));
  return (
    <div className="sf">
      {paywall && <Paywall onClose={() => setPaywall(false)} onAbonne={() => { setPaywall(false); setAbonne(true); setVersion((v) => v + 1); telecharger(); }} />}
      <button className="row small" style={{ gap: 6, alignSelf: "flex-start", background: "none", border: 0, padding: 0, color: "inherit" }} onClick={onAutre}><ArrowLeft size={15} /> Choisir un autre Short</button>
      <div className={`sf-grille ${demande.rendu}`}>
        <div className={`sf-media ${demande.rendu}`}>
          {pret
            ? <video key={version} src={`/api/short/${id}?fichier=1&v=${version}`} controls autoPlay playsInline />
            : (
              <>
                <img referrerPolicy="no-referrer" alt="" src={`https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`}
                  onError={(e) => { const i = e.currentTarget; if (!i.src.includes("hqdefault")) i.src = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`; }} />
                <div className={`tuile-voile${erreur ? " bad" : ""}`} role="status">
                  {erreur ? <span>{erreur}</span> : <><Loader2 size={26} className="spin" /><span>{job?.etat === "telechargement" ? "Récupération du passage…" : job?.etat === "montage" ? "Montage…" : "Préparation…"}</span><span className="bar"><span style={{ width: `${pct}%` }} /></span></>}
                </div>
              </>
            )}
        </div>
        <div className="sf-infos">
          <div className="sf-tete">
          <span className={`stk ${pret ? "lime" : ""}`}>{pret ? "Ton Short est prêt" : erreur ? "Le montage a échoué" : `Montage en cours · ${pct} %`}</span>
          <h1 className="sf-titre">{passage.titre}</h1>
          {passage.note !== null && (
            <div className="sf-score">
              <b>{fmtScore(passage.note)}<small>/10</small></b>
              <div className="col" style={{ gap: 6, minWidth: 0 }}>
                <span className="vp-jauge" aria-hidden><span style={{ width: `${Math.max(0, Math.min(10, passage.note)) * 10}%` }} /></span>
                <span className="small">Score de viralité du Short</span>
              </div>
            </div>
          )}
          </div>
          {passage.legende && (
            <div className="sf-legende">
              <div className="row" style={{ justifyContent: "space-between", gap: 8 }}><b>Légende à poster</b><CopierLegende texte={passage.legende} /></div>
              <p>{passage.legende}</p>
            </div>
          )}
          {pret
            ? <button className="btn lime sf-dl" onClick={() => (abonne ? telecharger() : setPaywall(true))}><Download size={18} /> {abonne ? "Télécharger le Short" : "Télécharger sans filigrane"}</button>
            : <button className="btn lime sf-dl" disabled><Loader2 size={18} className="spin" /> {erreur ? "Indisponible" : "Création…"}</button>}
          <span className="small sf-meta">{demande.rendu === "vertical" ? "Vertical 1080 × 1920" : "Horizontal 1920 × 1080"} · {fmtDur(passage.end - passage.start)}{pret && !abonne ? " · aperçu avec filigrane" : ""}</span>
        </div>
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
  return <div className="row small" aria-live="polite"><Loader2 size={16} className="spin" /> {label} {sec > 2 ? `${sec} s` : ""}</div>;
}

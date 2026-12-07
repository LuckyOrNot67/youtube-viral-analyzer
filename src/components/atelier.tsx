"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Check, Copy, Download, Loader2, Monitor, Scissors, Smartphone, X } from "lucide-react";
import { Cover } from "@/components/Cover";

// L'atelier : la tuile 9:16 de chaque passage, où le Short se crée puis se lit sans rien faire bouger autour, et la
// fenêtre qui demande, au moment de créer, s'il le faut en vertical ou en horizontal.

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const j = await r.json().catch(() => ({ error: "Réponse illisible." }));
  if (!r.ok) throw new Error(j.error ?? "Erreur.");
  return j as T;
}

/** Vertical : le montage auto (le cadre passe sur celui qui parle). Horizontal : l'image entière. */
export type Rendu = "vertical" | "horizontal";
/** Ce qu'il faut pour créer un Short : le passage, son titre, sa légende et le rendu choisi. */
export type Demande = { start: number; end: number; titre: string; legende?: string | null; rendu: Rendu };

/** « Vertical ou horizontal ? », posé au moment de créer un Short. Échap ou un clic à côté annule. */
export function ChoixRendu({ videoId, onChoix, onClose }: { videoId: string; onChoix: (r: Rendu) => void; onClose: () => void }) {
  useEffect(() => {
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", touche);
    return () => document.removeEventListener("keydown", touche);
  }, [onClose]);
  const image = `https://i.ytimg.com/vi/${videoId}/maxres2.jpg`;
  return (
    <div className="apercu" role="dialog" aria-modal="true" aria-labelledby="choix-rendu-titre" onClick={onClose}>
      <div className="choix-rendu" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <b id="choix-rendu-titre" className="panel-t">Ton Short, en vertical ou en horizontal ?</b>
          <button className="icon-btn" onClick={onClose} aria-label="Annuler"><X size={18} /></button>
        </div>
        <div className="choix-rendu-opts">
          <button type="button" className="rendu-opt" onClick={() => onChoix("vertical")} autoFocus>
            <span className="rendu-ecran v"><img src={image} alt="" referrerPolicy="no-referrer" style={{ objectPosition: "25% 40%" }} /><img src={image} alt="" referrerPolicy="no-referrer" style={{ objectPosition: "75% 40%" }} /></span>
            <span className="col" style={{ gap: 4 }}>
              <b><Smartphone size={16} /> Vertical</b>
              <span className="small">Pour TikTok, Reels, Shorts. Le montage suit celui qui parle ; la webcam passe en haut si c&apos;est un stream.</span>
            </span>
          </button>
          <button type="button" className="rendu-opt" onClick={() => onChoix("horizontal")}>
            <span className="rendu-ecran h"><img src={image} alt="" referrerPolicy="no-referrer" /></span>
            <span className="col" style={{ gap: 4 }}>
              <b><Monitor size={16} /> Horizontal</b>
              <span className="small">L&apos;image entière, rien n&apos;est coupé.</span>
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

type Job = { etat: "attente" | "telechargement" | "montage" | "pret" | "erreur"; progression: number; erreur: string | null };

/** Une tuile 9:16 : la couverture, puis la création en cours par-dessus, puis la vidéo prête à sa place. Elle garde
 *  toujours la même taille : rien ne bouge autour. */
export function Tuile({ videoId, decale, haut, titre, bas, actif, onVoir, demande, onCreer }: {
  videoId: string; decale: number; haut: ReactNode; titre: ReactNode; bas: ReactNode; actif: boolean; onVoir: () => void;
  demande: Demande | null; onCreer: () => void;
}) {
  const couverture = <Cover videoId={videoId} decale={decale} actif={actif} onClick={onVoir} haut={haut} titre={titre} bas={bas} />;
  if (demande) return <Creation videoId={videoId} demande={demande} couverture={couverture} />;
  return (
    <div className="tuile">
      <div className="tuile-media">{couverture}</div>
      <button className="btn sm" onClick={onCreer}><Scissors size={15} /> Créer le Short</button>
    </div>
  );
}

/** Crée le Short dès l'ouverture et suit sa progression ; prêt, il se lit dans la tuile, avec de quoi le télécharger. */
function Creation({ videoId, demande, couverture }: { videoId: string; demande: Demande; couverture: ReactNode }) {
  const [job, setJob] = useState<{ id: string; j: Job } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { start, end, titre, rendu } = demande;

  useEffect(() => {
    setErr(null); setJob(null);
    api<{ id: string }>("/api/short", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ videoId, start, end, titre, rendu }) })
      .then(({ id }) => setJob({ id, j: { etat: "attente", progression: 0, erreur: null } }))
      .catch((x) => setErr(x.message));
  }, [videoId, start, end, titre, rendu]);

  useEffect(() => {
    if (!job || job.j.etat === "pret" || job.j.etat === "erreur") return;
    const t = setTimeout(() => {
      api<Job>(`/api/short/${job.id}`).then((j) => setJob({ id: job.id, j })).catch((x) => setErr(x.message));
    }, 1200);
    return () => clearTimeout(t);
  }, [job]);

  const fail = err ?? job?.j.erreur;
  if (job?.j.etat === "pret") {
    return (
      <div className="tuile">
        <div className="tuile-media"><video src={`/api/short/${job.id}?fichier=1`} controls playsInline preload="metadata" /></div>
        <div className="tuile-actions">
          <a className="btn sm lime" href={`/api/short/${job.id}?fichier=1&telecharger=1`} download><Download size={15} /> Télécharger</a>
          {demande.legende && <CopierLegende texte={demande.legende} />}
        </div>
      </div>
    );
  }
  const pct = Math.max(4, Math.round((job?.j.progression ?? 0) * 100));
  return (
    <div className="tuile">
      <div className="tuile-media">
        {couverture}
        <div className={`tuile-voile${fail ? " bad" : ""}`} role="status">
          {fail ? <span>{fail}</span> : <><Loader2 size={22} className="spin" /><span>{job?.j.etat === "telechargement" ? "Téléchargement…" : job?.j.etat === "montage" ? "Montage…" : "Préparation…"}</span><span className="bar"><span style={{ width: `${pct}%` }} /></span></>}
        </div>
      </div>
      <button className="btn sm ghost" disabled>{fail ? "Échec" : `${rendu === "vertical" ? "Vertical" : "Horizontal"} · ${pct} %`}</button>
    </div>
  );
}

/** La légende à poster (description et hashtags), copiée d'un clic. */
function CopierLegende({ texte }: { texte: string }) {
  const [copie, setCopie] = useState(false);
  const copier = () => navigator.clipboard.writeText(texte).then(() => { setCopie(true); setTimeout(() => setCopie(false), 1500); }).catch(() => {});
  return <button className="btn sm ghost" onClick={copier} title={texte} aria-label="Copier la légende suggérée">{copie ? <Check size={15} /> : <Copy size={15} />} Légende</button>;
}

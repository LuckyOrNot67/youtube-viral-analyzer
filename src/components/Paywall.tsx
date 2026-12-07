"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Check, Loader2, X } from "lucide-react";

// Les offres, au moment de débloquer un Short (et depuis le profil). Une liste simple : on coche une offre, au mois ou à
// l'année, puis « Commencer ». Fermer la fenêtre depuis un Short propose une dernière offre (l'offre Créateur à
// l'année), une seule fois. Tant que le paiement n'est pas branché, choisir une offre l'active sans payer (mode test,
// annoncé dans la fenêtre). Tous les prix viennent de la config : rien n'est inventé ici.

export type Offre = { id: "createur" | "expert" | "pro"; nom: string; prixMois: number; prixMoisAnnuel: number; recherchesParJour: number; videosParMois: number; shortsParVideo: number };
export type InfosCompte = { compte: { email: string; formule: Offre["id"] | null; periode: "mois" | "annee" | null } | null; offres: Offre[]; paiement: boolean };
type Periode = "mois" | "annee";

export const euros = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }) + " €";

export async function infosCompte(): Promise<InfosCompte> {
  const r = await fetch("/api/compte", { cache: "no-store" });
  return r.json();
}

const parMois = (o: Offre, p: Periode) => (p === "annee" ? o.prixMoisAnnuel : o.prixMois);
const parAn = (o: Offre) => Math.round(o.prixMoisAnnuel * 12);
const parJour = (o: Offre, p: Periode) => (parMois(o, p) * 12) / 365;
const remise = (o: Offre) => Math.round((1 - o.prixMoisAnnuel / o.prixMois) * 100);

/** `derniereOffre` : à la fermeture, proposer une dernière fois l'offre Créateur à l'année. */
export function Paywall({ titre = "Débloque ton Short.", derniereOffre = false, onAbonne, onClose }: { titre?: string; derniereOffre?: boolean; onAbonne: () => void; onClose: () => void }) {
  const [infos, setInfos] = useState<InfosCompte | null>(null);
  const [periode, setPeriode] = useState<Periode>("annee");
  const [choix, setChoix] = useState<Offre["id"]>("expert");
  const [envoi, setEnvoi] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [derniere, setDerniere] = useState(false);

  useEffect(() => { infosCompte().then(setInfos).catch(() => setErr("Impossible de charger les offres.")); }, []);
  const offreFinale = infos?.offres.find((o) => o.id === "createur") ?? null;
  const fermer = () => {
    if (derniereOffre && !derniere && offreFinale && !infos?.compte?.formule) setDerniere(true);
    else onClose();
  };
  useEffect(() => {
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") fermer(); };
    document.addEventListener("keydown", touche);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", touche); document.body.style.overflow = ""; };
  });

  const activer = async (formule: Offre["id"], p: Periode) => {
    setEnvoi(true); setErr(null);
    const r = await fetch("/api/abonnement", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ formule, periode: p }) });
    if (r.ok) onAbonne();
    else { setErr((await r.json().catch(() => ({}))).error ?? "Ça n'a pas marché. Réessaie."); setEnvoi(false); }
  };

  if (derniere && offreFinale) return <DerniereOffre o={offreFinale} envoi={envoi} err={err} test={!infos?.paiement} onOui={() => activer("createur", "annee")} onNon={onClose} />;

  const o = infos?.offres.find((x) => x.id === choix) ?? null;
  const actuelle = infos?.compte?.formule === choix && infos?.compte?.periode === periode;
  return (
    <div className="apercu" role="dialog" aria-modal="true" aria-labelledby="pw-titre" onClick={fermer}>
      <div className="pw" onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn pw-x" onClick={fermer} aria-label="Fermer"><X size={18} /></button>
        <div className="col" style={{ gap: 8 }}>
          <span className="pw-etape">Dernière étape</span>
          <b id="pw-titre" className="pw-titre">{titre}</b>
          <span className="small pw-sous">Télécharge tes Shorts sans filigrane, en qualité d&apos;origine.</span>
        </div>
        <div className="pw-periode" role="radiogroup" aria-label="Facturation">
          <button role="radio" aria-checked={periode === "mois"} className={periode === "mois" ? "on" : ""} onClick={() => setPeriode("mois")}>Mensuel</button>
          <button role="radio" aria-checked={periode === "annee"} className={periode === "annee" ? "on" : ""} onClick={() => setPeriode("annee")}>Annuel {infos && <span>−{remise(infos.offres[0])} %</span>}</button>
        </div>
        {!infos ? <div className="skeleton" style={{ height: 230, borderRadius: 18 }} /> : (
          <div className="pw-offres" role="radiogroup" aria-label="Offre">
            {infos.offres.map((x) => (
              <button key={x.id} role="radio" aria-checked={choix === x.id} className={`pw-offre${choix === x.id ? " on" : ""}`} onClick={() => setChoix(x.id)}>
                <span className="pw-radio" aria-hidden />
                <span className="col" style={{ gap: 3, minWidth: 0, alignItems: "flex-start" }}>
                  <span className="row" style={{ gap: 8 }}><b className="pw-nom">{x.nom}</b>{x.id === "expert" && <span className="pw-reco">Recommandé</span>}</span>
                  <span className="small">{x.videosParMois} vidéos par mois · {x.shortsParVideo} Shorts par vidéo</span>
                </span>
                <span className="pw-prix">
                  <b>{euros(parMois(x, periode))}<small>/mois</small></b>
                  <span>{euros(Math.round(parJour(x, periode) * 100) / 100)} par jour</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {o && (
          <div className="pw-debloque">
            <b>Ce que tu débloques</b>
            <ul>
              <li><Check size={16} /> Téléchargement sans filigrane</li>
              <li><Check size={16} /> Qualité d&apos;origine, vertical ou horizontal</li>
              <li><Check size={16} /> {o.shortsParVideo} Shorts par vidéo, {o.videosParMois} vidéos par mois</li>
              <li><Check size={16} /> {o.recherchesParJour} recherches par jour</li>
            </ul>
          </div>
        )}
        {err && <div className="notice bad" role="alert">{err}</div>}
        <button className="btn lime pw-go" disabled={!o || envoi || actuelle} onClick={() => o && activer(o.id, periode)}>
          {envoi ? <Loader2 size={18} className="spin" /> : null}{actuelle ? "Ton offre actuelle" : "Commencer"}{!envoi && !actuelle && <ArrowRight size={18} />}
        </button>
        {o && <span className="small pw-total">{periode === "annee" ? `${euros(parAn(o))} par an, soit ${euros(o.prixMoisAnnuel)} par mois.` : `${euros(o.prixMois)} par mois.`}</span>}
        {infos && !infos.paiement && <p className="pw-test small">Mode test : le paiement n&apos;est pas encore branché. « Commencer » active l&apos;offre tout de suite, sans payer.</p>}
      </div>
    </div>
  );
}

/** La dernière offre, à la fermeture des offres : Créateur à l'année, avec la remise réelle sur le prix au mois. */
function DerniereOffre({ o, envoi, err, test, onOui, onNon }: { o: Offre; envoi: boolean; err: string | null; test: boolean; onOui: () => void; onNon: () => void }) {
  return (
    <div className="apercu" role="dialog" aria-modal="true" aria-labelledby="do-titre" onClick={onNon}>
      <div className="do" onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn pw-x" onClick={onNon} aria-label="Fermer"><X size={18} /></button>
        <img className="do-img" src="/3d/flame.webp" alt="" />
        <span className="pw-etape">Avant de partir</span>
        <b id="do-titre" className="do-titre">Une dernière offre <span className="it acc">pour toi.</span></b>
        <div className="do-carte">
          <span className="row" style={{ gap: 8, justifyContent: "center" }}><b>{o.nom} à l&apos;année</b><span className="pw-reco">−{remise(o)} %</span></span>
          <span className="do-prix"><s>{euros(o.prixMois)}</s><b>{euros(o.prixMoisAnnuel)}</b><small>/mois</small></span>
          <span className="small">{euros(parAn(o))} par an, soit 2 mois offerts. Tes Shorts sans filigrane.</span>
        </div>
        {err && <div className="notice bad" role="alert">{err}</div>}
        <button className="btn lime pw-go" disabled={envoi} onClick={onOui}>{envoi && <Loader2 size={18} className="spin" />}Profiter de l&apos;offre</button>
        <button className="do-non" onClick={onNon}>Non merci</button>
        {test && <p className="pw-test small">Mode test : l&apos;offre s&apos;active sans payer.</p>}
      </div>
    </div>
  );
}

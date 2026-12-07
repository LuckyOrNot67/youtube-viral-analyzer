"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, X } from "lucide-react";

// Les offres, au moment où on veut télécharger un Short sans filigrane (et depuis le profil). Choisir une offre
// l'active ; tant que le paiement n'est pas branché, c'est sans payer (mode test, annoncé dans la fenêtre).

export type Offre = { id: "createur" | "expert" | "pro"; nom: string; prixMois: number; prixMoisAnnuel: number; recherchesParJour: number; videosParMois: number; shortsParVideo: number };
export type InfosCompte = { compte: { email: string; formule: Offre["id"] | null; periode: "mois" | "annee" | null } | null; offres: Offre[]; paiement: boolean };

export const euros = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";

export async function infosCompte(): Promise<InfosCompte> {
  const r = await fetch("/api/compte", { cache: "no-store" });
  return r.json();
}

export function Paywall({ titre = "Télécharge ton Short sans filigrane.", onAbonne, onClose }: { titre?: string; onAbonne: () => void; onClose: () => void }) {
  const [infos, setInfos] = useState<InfosCompte | null>(null);
  const [periode, setPeriode] = useState<"mois" | "annee">("annee");
  const [envoi, setEnvoi] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { infosCompte().then(setInfos).catch(() => setErr("Impossible de charger les offres.")); }, []);
  useEffect(() => {
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", touche);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", touche); document.body.style.overflow = ""; };
  }, [onClose]);

  const choisir = async (id: Offre["id"]) => {
    setEnvoi(id); setErr(null);
    const r = await fetch("/api/abonnement", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ formule: id, periode }) });
    if (r.ok) onAbonne();
    else { setErr((await r.json().catch(() => ({}))).error ?? "Ça n'a pas marché. Réessaie."); setEnvoi(null); }
  };

  return (
    <div className="apercu" role="dialog" aria-modal="true" aria-labelledby="pw-titre" onClick={onClose}>
      <div className="pw" onClick={(e) => e.stopPropagation()}>
        <div className="pw-haut">
          <div className="col" style={{ gap: 6 }}>
            <b id="pw-titre" className="pw-titre">{titre}</b>
            <span className="small">Tes Shorts se téléchargent sans filigrane, en qualité d&apos;origine.</span>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={18} /></button>
        </div>
        <div className="pw-periode" role="radiogroup" aria-label="Facturation">
          <button role="radio" aria-checked={periode === "mois"} className={periode === "mois" ? "on" : ""} onClick={() => setPeriode("mois")}>Au mois</button>
          <button role="radio" aria-checked={periode === "annee"} className={periode === "annee" ? "on" : ""} onClick={() => setPeriode("annee")}>À l&apos;année <span>2 mois offerts</span></button>
        </div>
        {!infos ? <div className="skeleton" style={{ height: 300, borderRadius: 20 }} /> : (
          <div className="pw-offres">
            {infos.offres.map((o) => {
              const prix = periode === "annee" ? o.prixMoisAnnuel : o.prixMois;
              const actuelle = infos.compte?.formule === o.id;
              return (
                <div key={o.id} className={`pw-offre${o.id === "expert" ? " mise" : ""}`}>
                  <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
                    <b className="pw-nom">{o.nom}</b>
                    {o.id === "expert" && <span className="stk lime">Recommandé</span>}
                  </div>
                  <div className="pw-prix"><b>{euros(prix)}</b><span>/ mois</span></div>
                  <span className="small pw-factu">{periode === "annee" ? `${euros(Math.round(prix * 12))} facturés par an` : "Facturé chaque mois"}</span>
                  <ul>
                    <li><Check size={15} /> {o.recherchesParJour} recherches par jour</li>
                    <li><Check size={15} /> {o.videosParMois} vidéos analysées par mois</li>
                    <li><Check size={15} /> {o.shortsParVideo} Shorts par vidéo</li>
                    <li><Check size={15} /> Téléchargement sans filigrane</li>
                  </ul>
                  <button className={`btn ${o.id === "expert" ? "lime" : "ghost"} pw-choisir`} disabled={envoi !== null || actuelle} onClick={() => choisir(o.id)}>
                    {envoi === o.id ? <Loader2 size={17} className="spin" /> : null}{actuelle ? "Ton offre actuelle" : `Choisir ${o.nom}`}
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {err && <div className="notice bad" role="alert">{err}</div>}
        {infos && !infos.paiement && <p className="pw-test small">Mode test : le paiement n&apos;est pas encore branché. Choisir une offre l&apos;active tout de suite, sans payer.</p>}
      </div>
    </div>
  );
}

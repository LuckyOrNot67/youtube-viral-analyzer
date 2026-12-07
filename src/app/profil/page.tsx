"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { ArrowRight, Check, CreditCard, Download, Film, Loader2, Lock, LogOut, Mail, UserRound } from "lucide-react";
import { fmtDur } from "@/components/bits";
import { pseudoDe } from "@/components/MenuProfil";
import { Paywall, euros, infosCompte, type InfosCompte } from "@/components/Paywall";

// Les paramètres, comme dans tous les logiciels en ligne : le menu à gauche (mon compte, mon abonnement, mes Shorts,
// et la déconnexion tout en bas), le contenu à droite. L'onglet est dans l'adresse (?onglet=abonnement).

type MonShort = { id: string; videoId: string; duree: number; rendu: "vertical" | "horizontal"; titre: string; videoTitre: string; at: number };
type Onglet = "compte" | "abonnement" | "shorts";

const quand = (t: number) => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });

export default function Profil() {
  return <Suspense><Parametres /></Suspense>;
}

function Parametres() {
  const router = useRouter();
  const params = useSearchParams();
  const brut = params.get("onglet");
  const onglet: Onglet = brut === "abonnement" || brut === "shorts" ? brut : "compte";
  const [infos, setInfos] = useState<InfosCompte | null>(null);
  const [shorts, setShorts] = useState<MonShort[] | null>(null);
  const [paywall, setPaywall] = useState(false);

  const charger = useCallback(() => {
    infosCompte().then((i) => { if (!i.compte) router.replace("/connexion?suite=%2Fprofil"); else setInfos(i); }).catch(() => {});
    fetch("/api/profil/shorts", { cache: "no-store" }).then((r) => r.json()).then((j) => setShorts(j.shorts ?? [])).catch(() => setShorts([]));
  }, [router]);
  useEffect(() => { charger(); }, [charger]);

  const sortir = async () => {
    await fetch("/api/compte/deconnexion", { method: "POST" });
    router.replace("/"); router.refresh();
  };
  const aller = (o: Onglet) => router.replace(o === "compte" ? "/profil" : `/profil?onglet=${o}`, { scroll: false });
  const abonne = Boolean(infos?.compte?.formule);

  return (
    <div className="pa">
      {paywall && <Paywall titre="Choisis ton offre." onClose={() => setPaywall(false)} onAbonne={() => { setPaywall(false); charger(); router.refresh(); }} />}
      <aside className="pa-menu">
        <b className="pa-h">Paramètres</b>
        <nav className="pa-nav" aria-label="Paramètres">
          <button className={onglet === "compte" ? "on" : ""} onClick={() => aller("compte")}><UserRound size={18} /> Mon compte</button>
          <button className={onglet === "abonnement" ? "on" : ""} onClick={() => aller("abonnement")}><CreditCard size={18} /> Mon abonnement</button>
          <button className={onglet === "shorts" ? "on" : ""} onClick={() => aller("shorts")}><Film size={18} /> Mes Shorts {shorts && shorts.length > 0 && <span className="pa-nb">{shorts.length}</span>}</button>
        </nav>
        <button className="pa-sortir" onClick={sortir}><LogOut size={17} /> Se déconnecter</button>
      </aside>

      <section className="pa-contenu">
        {!infos ? <div className="skeleton" style={{ height: 320 }} />
          : onglet === "compte" ? <Compte email={infos.compte!.email} />
          : onglet === "abonnement" ? <Abonnement infos={infos} onOffres={() => setPaywall(true)} onArret={() => fetch("/api/abonnement", { method: "DELETE" }).then(() => { charger(); router.refresh(); })} />
          : <Shorts shorts={shorts} abonne={abonne} onOffres={() => setPaywall(true)} />}
      </section>
    </div>
  );
}

function Compte({ email }: { email: string }) {
  const pseudo = pseudoDe(email);
  const [mdp, setMdp] = useState(false);
  return (
    <div className="col" style={{ gap: 28 }}>
      <div className="pa-ident">
        <span className="pa-av">{pseudo[0]}</span>
        <b className="pa-pseudo">{pseudo}</b>
      </div>
      <div className="pa-lignes">
        <div className="pa-ligne">
          <span className="pa-l">Email</span>
          <span className="pa-champ"><Mail size={17} /> {email}</span>
        </div>
        <div className="pa-ligne">
          <span className="pa-l">Connexion<small>Ta façon d&apos;accéder au compte</small></span>
          <span className="pa-champ"><Lock size={17} /> Email et mot de passe</span>
        </div>
        {mdp ? <ChangerMdp onFini={() => setMdp(false)} /> : (
          <button className="pa-ligne pa-lien" onClick={() => setMdp(true)}>
            <span className="pa-l">Changer le mot de passe</span>
            <ArrowRight size={18} />
          </button>
        )}
      </div>
    </div>
  );
}

function ChangerMdp({ onFini }: { onFini: () => void }) {
  const [actuel, setActuel] = useState("");
  const [nouveau, setNouveau] = useState("");
  const [etat, setEtat] = useState<"" | "envoi" | "ok">("");
  const [err, setErr] = useState<string | null>(null);
  const envoyer = async (e: React.FormEvent) => {
    e.preventDefault(); setEtat("envoi"); setErr(null);
    const r = await fetch("/api/compte/mot-de-passe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ actuel, nouveau }) });
    if (r.ok) { setEtat("ok"); setTimeout(onFini, 1500); return; }
    setErr((await r.json().catch(() => ({}))).error ?? "Ça n'a pas marché. Réessaie."); setEtat("");
  };
  return (
    <form className="pa-mdp" onSubmit={envoyer}>
      <b>Changer le mot de passe</b>
      <input className="input" type="password" autoComplete="current-password" required placeholder="Mot de passe actuel" value={actuel} onChange={(e) => setActuel(e.target.value)} />
      <input className="input" type="password" autoComplete="new-password" required minLength={8} placeholder="Nouveau (8 caractères minimum)" value={nouveau} onChange={(e) => setNouveau(e.target.value)} />
      {err && <div className="notice bad" role="alert">{err}</div>}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn sm lime" disabled={etat !== ""}>{etat === "envoi" ? <Loader2 size={15} className="spin" /> : etat === "ok" ? <Check size={15} /> : null}{etat === "ok" ? "C'est changé" : "Enregistrer"}</button>
        <button type="button" className="btn sm ghost" onClick={onFini}>Annuler</button>
      </div>
    </form>
  );
}

function Abonnement({ infos, onOffres, onArret }: { infos: InfosCompte; onOffres: () => void; onArret: () => void }) {
  const c = infos.compte!;
  const o = infos.offres.find((x) => x.id === c.formule);
  return (
    <div className="col" style={{ gap: 22 }}>
      <h1 className="pa-titre">Mon abonnement</h1>
      {!o ? (
        <div className="pa-carte vide">
          <b>Pas d&apos;abonnement actif</b>
          <span className="small">Choisis une offre pour regarder et télécharger tes Shorts.</span>
          <button className="btn lime" onClick={onOffres}>Voir les offres</button>
        </div>
      ) : (
        <div className="pa-carte">
          <div className="row" style={{ justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div className="col" style={{ gap: 4 }}>
              <span className="pa-l">Ton offre</span>
              <b className="pa-offre">{o.nom}</b>
            </div>
            <div className="pa-prix"><b>{euros(c.periode === "annee" ? o.prixMoisAnnuel : o.prixMois)}</b><span>/mois{c.periode === "annee" ? ", à l'année" : ""}</span></div>
          </div>
          <ul className="pa-avantages">
            <li><Check size={16} /> {o.recherchesParJour} recherches par jour</li>
            <li><Check size={16} /> {o.videosParMois} vidéos par mois</li>
            <li><Check size={16} /> {o.shortsParVideo} Shorts par vidéo</li>
            <li><Check size={16} /> Tes Shorts à télécharger</li>
          </ul>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <button className="btn sm ghost" onClick={onOffres}>Changer d&apos;offre</button>
            {!infos.paiement && <button className="btn sm ghost" onClick={onArret}>Arrêter</button>}
          </div>
        </div>
      )}
    </div>
  );
}

function Shorts({ shorts, abonne, onOffres }: { shorts: MonShort[] | null; abonne: boolean; onOffres: () => void }) {
  return (
    <div className="col" style={{ gap: 22 }}>
      <h1 className="pa-titre">Mes Shorts</h1>
      {shorts === null ? <div className="skeleton" style={{ height: 260 }} />
        : shorts.length === 0 ? <p className="small">Aucun Short pour l&apos;instant. <Link href="/" className="acc">Trouve une vidéo qui cartonne</Link> et sors-en ton premier.</p>
        : (
          <div className="pf-grille">
            {shorts.map((s) => (
              <article key={s.id} className="pf-short">
                <div className={`pf-media ${s.rendu}`}>{abonne
                  ? <video src={`/api/short/${s.id}?fichier=1#t=0.5`} controls playsInline preload="metadata" />
                  : <img src={`/api/short/${s.id}?image=1`} alt="" />}</div>
                <b className="pf-titre">{s.titre}</b>
                <span className="small pf-meta">{quand(s.at)} · {s.rendu === "vertical" ? "Vertical" : "Horizontal"} · {fmtDur(s.duree)}</span>
                {abonne
                  ? <a className="btn sm lime" href={`/api/short/${s.id}?fichier=1&telecharger=1`} download><Download size={15} /> Télécharger</a>
                  : <button className="btn sm ghost" onClick={onOffres}><Lock size={15} /> Débloquer</button>}
              </article>
            ))}
          </div>
        )}
    </div>
  );
}

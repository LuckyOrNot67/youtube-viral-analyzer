"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, LogOut } from "lucide-react";
import { fmtDur } from "@/components/bits";
import { Paywall, euros, infosCompte, type InfosCompte } from "@/components/Paywall";

// Le profil, tout simple : le compte (email, offre, déconnexion) et tous les Shorts créés, à revoir et télécharger.

type MonShort = { id: string; videoId: string; duree: number; rendu: "vertical" | "horizontal"; titre: string; videoTitre: string; at: number };

const quand = (t: number) => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });

export default function Profil() {
  const router = useRouter();
  const [infos, setInfos] = useState<InfosCompte | null>(null);
  const [shorts, setShorts] = useState<MonShort[] | null>(null);
  const [paywall, setPaywall] = useState(false);
  const [version, setVersion] = useState(0);

  const charger = useCallback(() => {
    infosCompte().then((i) => { if (!i.compte) router.replace("/connexion?suite=%2Fprofil"); else setInfos(i); }).catch(() => {});
    fetch("/api/profil/shorts", { cache: "no-store" }).then((r) => r.json()).then((j) => setShorts(j.shorts ?? [])).catch(() => setShorts([]));
  }, [router]);
  useEffect(() => { charger(); }, [charger]);

  const deconnexion = async () => {
    await fetch("/api/compte/deconnexion", { method: "POST" });
    router.replace("/"); router.refresh();
  };
  const resilier = async () => {
    await fetch("/api/abonnement", { method: "DELETE" });
    charger(); setVersion((v) => v + 1);
  };

  const c = infos?.compte;
  const offre = infos?.offres.find((o) => o.id === c?.formule);
  const abonne = Boolean(c?.formule);

  return (
    <div className="pf">
      {paywall && <Paywall titre="Choisis ton offre." onClose={() => setPaywall(false)} onAbonne={() => { setPaywall(false); charger(); setVersion((v) => v + 1); }} />}
      <h1 className="h h-l" style={{ margin: 0 }}>Ton <span className="it acc">profil.</span></h1>

      <section className="pf-compte">
        <div className="pf-ligne">
          <span className="pf-l">Compte</span>
          <span className="pf-v">{c?.email ?? "…"}</span>
          <button className="btn sm ghost" onClick={deconnexion}><LogOut size={15} /> Se déconnecter</button>
        </div>
        <div className="pf-ligne">
          <span className="pf-l">Offre</span>
          <span className="pf-v">{offre ? <>{offre.nom} · {euros(c?.periode === "annee" ? offre.prixMoisAnnuel : offre.prixMois)} / mois{c?.periode === "annee" ? ", à l'année" : ""}</> : "Pas d'abonnement"}</span>
          {abonne
            ? <span className="row" style={{ gap: 8 }}><button className="btn sm ghost" onClick={() => setPaywall(true)}>Changer</button>{infos && !infos.paiement && <button className="btn sm ghost" onClick={resilier}>Arrêter</button>}</span>
            : <button className="btn sm lime" onClick={() => setPaywall(true)}>Voir les offres</button>}
        </div>
      </section>

      <section className="col" style={{ gap: 14 }}>
        <h2 className="pf-h2">Tes Shorts {shorts && shorts.length > 0 && <span className="dim">· {shorts.length}</span>}</h2>
        {shorts === null ? <div className="skeleton" style={{ height: 260, borderRadius: 20 }} />
          : shorts.length === 0 ? <p className="small">Aucun Short pour l&apos;instant. <Link href="/" className="acc">Trouve une vidéo qui cartonne</Link> et sors-en ton premier.</p>
          : (
            <div className="pf-grille">
              {shorts.map((s) => (
                <article key={s.id} className="pf-short">
                  <div className={`pf-media ${s.rendu}`}>{abonne
                    ? <video key={version} src={`/api/short/${s.id}?fichier=1#t=0.5`} controls playsInline preload="metadata" />
                    : <img src={`/api/short/${s.id}?image=1`} alt="" />}</div>
                  <b className="pf-titre">{s.titre}</b>
                  <span className="small pf-meta">{s.videoTitre}</span>
                  <span className="small pf-meta">{quand(s.at)} · {s.rendu === "vertical" ? "Vertical" : "Horizontal"} · {fmtDur(s.duree)}</span>
                  {abonne
                    ? <a className="btn sm lime" href={`/api/short/${s.id}?fichier=1&telecharger=1`} download><Download size={15} /> Télécharger</a>
                    : <button className="btn sm ghost" onClick={() => setPaywall(true)}><Download size={15} /> Débloquer</button>}
                </article>
              ))}
            </div>
          )}
      </section>
    </div>
  );
}

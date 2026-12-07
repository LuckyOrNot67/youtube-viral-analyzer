"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BarreNiche, type Niche } from "@/components/BarreNiche";

// La recherche : on choisit ses créateurs et ses sujets dans une seule barre (déjà remplie avec la niche enregistrée),
// puis « Voir ce qui cartonne » ouvre les résultats. Le logo ramène toujours ici.

export default function Recherche() {
  const router = useRouter();
  const [niche, setNiche] = useState<Niche | null | undefined>(undefined);

  useEffect(() => {
    fetch("/api/niche").then((r) => r.json()).then((j) => setNiche(j.niche ?? null)).catch(() => setNiche(null));
  }, []);

  return (
    <section className="hero accueil">
      <span className="accroche"><span className="point" aria-hidden />Pour les créateurs de Shorts</span>
      <h1 className="h h-xl">Sors le clip <span className="it">avant tout le monde.</span></h1>
      <p className="sub">Choisis tes créateurs préférés et les sujets de ta niche. On te montre leurs vidéos qui cartonnent, prêtes à couper en Short.</p>
      {niche === undefined
        ? <div className="skeleton" style={{ width: "100%", maxWidth: 720, height: 68, borderRadius: 34, marginTop: 12 }} />
        : <BarreNiche initiale={niche} onOk={(n) => { if (n.mots.length || n.chaines.length) router.push("/resultats"); }} />}
    </section>
  );
}

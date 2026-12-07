"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Loader2 } from "lucide-react";

// La connexion : demandée quand on veut voir les résultats (après avoir choisi sa niche). Créer un compte ou se
// connecter, puis on revient à la page demandée.

export default function Connexion() {
  return <Suspense><Formulaire /></Suspense>;
}

function Formulaire() {
  const router = useRouter();
  const params = useSearchParams();
  const brut = params.get("suite") ?? "/resultats";
  const suite = brut.startsWith("/") && !brut.startsWith("//") ? brut : "/resultats";
  const [mode, setMode] = useState<"inscription" | "connexion">("inscription");
  const [email, setEmail] = useState("");
  const [mdp, setMdp] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const envoyer = async (e: React.FormEvent) => {
    e.preventDefault(); setEnvoi(true); setErr(null);
    const r = await fetch(`/api/compte/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, mdp }) });
    if (r.ok) { router.replace(suite); router.refresh(); return; }
    const j = await r.json().catch(() => ({}));
    setErr(j.error ?? "Ça n'a pas marché. Réessaie.");
    if (r.status === 409 && mode === "inscription") setMode("connexion");
    setEnvoi(false);
  };

  return (
    <section className="cx">
      <div className="cx-carte">
        <div className="col" style={{ gap: 8 }}>
          <h1 className="cx-titre">{mode === "inscription" ? <>Crée ton compte pour voir <span className="it acc">ce qui cartonne.</span></> : <>Content de te <span className="it acc">revoir.</span></>}</h1>
          <p className="small" style={{ margin: 0 }}>{mode === "inscription" ? "Gratuit pour chercher et essayer. Ta niche est gardée." : "Connecte-toi pour retrouver ta niche et tes Shorts."}</p>
        </div>
        <div className="cx-onglets" role="tablist">
          <button role="tab" aria-selected={mode === "inscription"} className={mode === "inscription" ? "on" : ""} onClick={() => { setMode("inscription"); setErr(null); }}>Créer un compte</button>
          <button role="tab" aria-selected={mode === "connexion"} className={mode === "connexion" ? "on" : ""} onClick={() => { setMode("connexion"); setErr(null); }}>J&apos;ai déjà un compte</button>
        </div>
        <form className="col" style={{ gap: 12 }} onSubmit={envoyer}>
          <label className="cx-champ"><span>Email</span>
            <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="toi@email.fr" />
          </label>
          <label className="cx-champ"><span>Mot de passe</span>
            <input className="input" type="password" autoComplete={mode === "inscription" ? "new-password" : "current-password"} required minLength={mode === "inscription" ? 8 : 1} value={mdp} onChange={(e) => setMdp(e.target.value)} placeholder={mode === "inscription" ? "8 caractères minimum" : ""} />
          </label>
          {err && <div className="notice bad" role="alert">{err}</div>}
          <button className="btn lime cx-go" disabled={envoi}>{envoi && <Loader2 size={18} className="spin" />}{mode === "inscription" ? "Créer mon compte" : "Me connecter"}</button>
        </form>
      </div>
    </section>
  );
}

"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";

// La connexion : demandée quand on veut voir les résultats, une vidéo ou ses Shorts. Le formulaire à gauche, un
// visuel à droite (caché sur mobile). Une fois connecté, on revient exactement à la page demandée (`suite`) : la
// recherche, le lien de la vidéo ou la chaîne choisie sont gardés.

export default function Connexion() {
  return <Suspense><Formulaire /></Suspense>;
}

function Formulaire() {
  const router = useRouter();
  const params = useSearchParams();
  const brut = params.get("suite") ?? "/resultats";
  const suite = brut.startsWith("/") && !brut.startsWith("//") ? brut : "/resultats";
  const videoId = /^\/video\/([\w-]{11})/.exec(suite)?.[1] ?? null;
  const [mode, setMode] = useState<"inscription" | "connexion">("inscription");
  const [email, setEmail] = useState("");
  const [mdp, setMdp] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inscription = mode === "inscription";

  const envoyer = async (e: React.FormEvent) => {
    e.preventDefault(); setEnvoi(true); setErr(null);
    const r = await fetch(`/api/compte/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, mdp }) });
    if (r.ok) { router.replace(suite); router.refresh(); return; }
    const j = await r.json().catch(() => ({}));
    setErr(j.error ?? "Ça n'a pas marché. Réessaie.");
    if (r.status === 409 && inscription) setMode("connexion");
    setEnvoi(false);
  };
  const basculer = () => { setMode(inscription ? "connexion" : "inscription"); setErr(null); };

  return (
    <section className="cx">
      <div className="cx-gauche">
        <div className="cx-form">
          <div className="col" style={{ gap: 10 }}>
            <h1 className="cx-titre">{inscription ? <>Crée ton compte, <span className="it acc">c&apos;est gratuit.</span></> : <>Rebonjour, <span className="it acc">créateur.</span></>}</h1>
            <p className="cx-sous">{videoId ? "Ta vidéo t'attend : on t'y ramène juste après." : inscription ? "Ta recherche est gardée : tu la retrouves juste après." : "Connecte-toi pour retrouver ta recherche et tes Shorts."}</p>
          </div>
          <form className="col" style={{ gap: 14 }} onSubmit={envoyer}>
            <label className="cx-champ"><span>Email</span>
              <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="toi@email.fr" />
            </label>
            <label className="cx-champ"><span>Mot de passe</span>
              <input className="input" type="password" autoComplete={inscription ? "new-password" : "current-password"} required minLength={inscription ? 8 : 1} value={mdp} onChange={(e) => setMdp(e.target.value)} placeholder={inscription ? "8 caractères minimum" : "Ton mot de passe"} />
            </label>
            {err && <div className="notice bad" role="alert">{err}</div>}
            <button className="btn lime cx-go" disabled={envoi}>
              {envoi ? <Loader2 size={18} className="spin" /> : null}{inscription ? "Créer mon compte" : "Me connecter"}{!envoi && <ArrowRight size={18} />}
            </button>
          </form>
          <p className="cx-bascule">
            {inscription ? "Déjà un compte ?" : "Pas encore de compte ?"}{" "}
            <button type="button" onClick={basculer}>{inscription ? "Me connecter" : "Créer un compte"}</button>
          </p>
          <p className="cx-mention">En continuant, tu acceptes l&apos;utilisation d&apos;un cookie pour rester connecté. <Link href="/">Retour à l&apos;accueil</Link></p>
        </div>
      </div>
      <Visuel videoId={videoId} />
    </section>
  );
}

/** La moitié droite : une vidéo longue qui devient des Shorts, en une image. Si on venait d'une vidéo, c'est elle. */
function Visuel({ videoId }: { videoId: string | null }) {
  const image = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null;
  return (
    <div className="cx-droite" aria-hidden>
      <div className="cx-scene">
        <div className="cx-long">
          {image ? <img src={image} alt="" referrerPolicy="no-referrer" /> : <img className="cx-icone" src="/3d/play.webp" alt="" />}
          <span className="cx-tag">Vidéo longue</span>
        </div>
        <img className="cx-ciseaux" src="/3d/scissors.webp" alt="" />
        <div className="cx-shorts">
          {[22, 50, 78].map((x, i) => (
            <div key={x} className={`cx-short s${i}`}>
              {image ? <img src={image} alt="" referrerPolicy="no-referrer" style={{ objectPosition: `${x}% 50%` }} /> : <img className="cx-icone" src={["/3d/flame.webp", "/3d/bolt.webp", "/3d/clap.webp"][i]} alt="" />}
            </div>
          ))}
        </div>
      </div>
      <div className="cx-slogan">
        <b>Une vidéo qui cartonne.<br /><span className="it acc">Tes meilleurs Shorts.</span></b>
        <span>ClipFirst trouve les passages les plus viraux et les monte pour toi.</span>
      </div>
    </div>
  );
}

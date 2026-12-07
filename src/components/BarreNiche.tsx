"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Loader2, Search, X } from "lucide-react";
import { fmtNum } from "@/components/bits";

// La niche en une seule barre : on tape un sujet ou le nom d'un créateur, l'app propose les deux (le créateur avec sa
// photo s'il existe sur YouTube, le sujet sinon). Entrée garde la première proposition ; chaque choix devient une
// pastille dans la barre. « Voir ce qui perce » enregistre le tout.

export type ChaineSuivie = { id: string; titre: string; avatar: string | null; handle: string | null };
export type Niche = { mots: string[]; chaines: ChaineSuivie[] };
type Pastille = { type: "mot"; texte: string } | ({ type: "chaine" } & ChaineSuivie);
type Trouvee = { chaine: (ChaineSuivie & { abonnes: number | null }) | null; dabord: boolean };
type Proposition = { type: "mot"; texte: string } | ({ type: "chaine" } & ChaineSuivie & { abonnes: number | null });

const MOTS_MAX = 5, CHAINES_MAX = 10;
const ESSAIS = ["minecraft", "squeezie", "storytime", "musculation", "amixem"];

/** La chaîne au nom tapé, demandée une seule fois par saisie (la même promesse sert à l'affichage et à Entrée). */
const recherches = new Map<string, Promise<Trouvee>>();
function chercher(q: string): Promise<Trouvee> {
  const cle = q.trim().toLowerCase();
  let p = recherches.get(cle);
  if (!p) {
    p = fetch(`/api/niche/chaine?q=${encodeURIComponent(q.trim())}`).then((r) => r.json()).then((j) => (j.chaine !== undefined ? j : { chaine: null, dabord: false })).catch(() => ({ chaine: null, dabord: false }));
    recherches.set(cle, p);
  }
  return p;
}

/** Les propositions pour une saisie, dans l'ordre : la première est celle qu'Entrée choisit. */
function propositions(texte: string, t: Trouvee | null): Proposition[] {
  const mot: Proposition = { type: "mot", texte: texte.trim().replace(/^@/, "") };
  const estLien = /youtube\.com|youtu\.be|^@/i.test(texte.trim());
  if (!t?.chaine) return estLien ? [] : [mot];
  const chaine: Proposition = { type: "chaine", ...t.chaine };
  if (estLien) return [chaine];
  return t.dabord ? [chaine, mot] : [mot, chaine];
}

export function BarreNiche({ initiale, onOk, onAnnuler }: { initiale: Niche | null; onOk: (n: Niche) => void; onAnnuler?: () => void }) {
  const [pastilles, setPastilles] = useState<Pastille[]>(() => [
    ...(initiale?.chaines ?? []).map((c): Pastille => ({ type: "chaine", ...c })),
    ...(initiale?.mots ?? []).map((m): Pastille => ({ type: "mot", texte: m })),
  ]);
  const [texte, setTexte] = useState("");
  const [trouvee, setTrouvee] = useState<{ pour: string; t: Trouvee } | null>(null);
  const [actif, setActif] = useState(0);
  const [ouvert, setOuvert] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const champ = useRef<HTMLInputElement>(null);

  // La chaîne au nom tapé, cherchée quand on arrête de taper.
  const q = texte.trim();
  useEffect(() => {
    if (q.length < 2) return;
    const t = setTimeout(() => { chercher(q).then((r) => setTrouvee({ pour: q, t: r })); }, 300);
    return () => clearTimeout(t);
  }, [q]);
  const resultat = trouvee?.pour === q ? trouvee.t : null;
  const enCours = q.length >= 2 && !resultat;
  const props = q ? propositions(q, resultat) : [];
  const actifSur = Math.min(actif, Math.max(0, props.length - 1));

  const nbMots = pastilles.filter((p) => p.type === "mot").length;
  const nbChaines = pastilles.length - nbMots;

  /** Les pastilles avec la proposition en plus (rien ne change si elle y est déjà), ou pourquoi c'est impossible. */
  const avec = (p: Proposition): Pastille[] | string => {
    if (p.type === "mot") {
      if (pastilles.some((x) => x.type === "mot" && x.texte.toLowerCase() === p.texte.toLowerCase())) return pastilles;
      if (nbMots >= MOTS_MAX) return `${MOTS_MAX} sujets au plus : retire-en un pour en ajouter un autre.`;
      return [...pastilles, { type: "mot", texte: p.texte.slice(0, 40) }];
    }
    if (pastilles.some((x) => x.type === "chaine" && x.id === p.id)) return pastilles;
    if (nbChaines >= CHAINES_MAX) return `${CHAINES_MAX} créateurs au plus : retire-en un pour en ajouter un autre.`;
    return [...pastilles, { type: "chaine", id: p.id, titre: p.titre, avatar: p.avatar, handle: p.handle }];
  };
  /** Ajoute la proposition et vide le champ ; rend les pastilles à jour, ou null si ce n'était pas possible. */
  const ajouter = (p: Proposition): Pastille[] | null => {
    const r = avec(p);
    if (typeof r === "string") { setErreur(r); return null; }
    setErreur(null); setPastilles(r); setTexte(""); setActif(0); setOuvert(false); champ.current?.focus();
    return r;
  };

  /** Ce qui est tapé, avec la proposition choisie (on attend la réponse de YouTube si elle n'est pas arrivée). */
  const valider = async (): Promise<Pastille[] | null> => {
    if (!q) return pastilles;
    const choix = propositions(q, await chercher(q))[resultat ? actifSur : 0];
    if (!choix) { setErreur(`Aucune chaîne YouTube trouvée pour « ${q} ».`); return null; }
    return ajouter(choix);
  };

  const enregistrer = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (envoi) return;
    const tout = await valider();
    if (!tout) return;
    if (!tout.length) { setErreur("Tape un sujet ou le nom d'un créateur."); champ.current?.focus(); return; }
    setEnvoi(true); setErreur(null);
    try {
      const mots = tout.flatMap((p) => (p.type === "mot" ? [p.texte] : []));
      const chaines = tout.flatMap((p) => (p.type === "chaine" ? [p.id] : []));
      const r = await fetch("/api/niche", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mots, chaines }) });
      const j = await r.json();
      if (j.niche) onOk(j.niche);
      else setErreur(j.erreurs?.[0]?.raison ?? j.error ?? "Impossible d'enregistrer, réessaie.");
    } catch {
      setErreur("Le serveur ne répond pas. Réessaie.");
    } finally {
      setEnvoi(false);
    }
  };

  const touche = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && props.length) { e.preventDefault(); setOuvert(true); setActif((actifSur + 1) % props.length); }
    else if (e.key === "ArrowUp" && props.length) { e.preventDefault(); setActif((actifSur - 1 + props.length) % props.length); }
    else if (e.key === "Escape") setOuvert(false);
    else if (e.key === "Backspace" && !texte && pastilles.length) setPastilles(pastilles.slice(0, -1));
    else if (e.key === "Enter" || (e.key === "," && q)) {
      e.preventDefault();
      if (!q) { enregistrer(); return; }
      valider();
    }
  };

  const montrer = ouvert && q.length > 0;
  return (
    <form className="barre-zone" onSubmit={enregistrer} role="search">
      <div className={`barre${montrer ? " ouverte" : ""}`} onClick={() => champ.current?.focus()}>
        <Search size={20} className="barre-loupe" aria-hidden />
        <div className="barre-contenu">
          {pastilles.map((p, i) => (
            <span key={p.type === "mot" ? `m:${p.texte}` : `c:${p.id}`} className={`pastille ${p.type}`}>
              {p.type === "chaine" ? (p.avatar ? <img src={p.avatar} alt="" referrerPolicy="no-referrer" /> : <span className="pastille-ini">{p.titre[0]}</span>) : <Search size={13} aria-hidden />}
              {p.type === "chaine" ? p.titre : p.texte}
              <button type="button" aria-label={`Retirer ${p.type === "chaine" ? p.titre : p.texte}`} onClick={(e) => { e.stopPropagation(); setPastilles(pastilles.filter((_, k) => k !== i)); }}><X size={13} /></button>
            </span>
          ))}
          <input ref={champ} value={texte} autoFocus autoComplete="off" spellCheck={false} enterKeyHint="search"
            role="combobox" aria-expanded={montrer} aria-controls="barre-props" aria-label="Un sujet ou un créateur"
            aria-activedescendant={montrer && props.length ? `barre-prop-${actifSur}` : undefined}
            placeholder={pastilles.length ? "Ajoute un sujet ou un créateur…" : "minecraft, squeezie, storytime…"}
            onChange={(e) => { setTexte(e.target.value.replace(/,$/, "")); setActif(0); setOuvert(true); setErreur(null); }}
            onKeyDown={touche} onFocus={() => setOuvert(true)} onBlur={() => setTimeout(() => setOuvert(false), 150)} />
        </div>
        <button className="barre-go" disabled={envoi} aria-label="Voir ce qui perce">
          <span className="barre-go-txt">{envoi ? "On cherche…" : "Voir ce qui perce"}</span>
          <span className="barre-go-rond">{envoi ? <Loader2 size={18} className="spin" /> : <ArrowUpRight size={19} strokeWidth={2.4} />}</span>
        </button>

        {montrer && (
          <ul id="barre-props" className="barre-props" role="listbox" aria-label="Propositions">
            {props.map((p, i) => (
              <li key={p.type === "mot" ? "mot" : p.id} id={`barre-prop-${i}`} role="option" aria-selected={i === actifSur}
                className={i === actifSur ? "on" : undefined} onMouseEnter={() => setActif(i)}
                onMouseDown={(e) => { e.preventDefault(); ajouter(p); }}>
                {p.type === "chaine" ? (
                  <>
                    {p.avatar ? <img src={p.avatar} alt="" referrerPolicy="no-referrer" className="prop-ic" /> : <span className="prop-ic">{p.titre[0]}</span>}
                    <span className="prop-txt"><b>{p.titre}</b><span>{[p.handle, p.abonnes ? `${fmtNum(p.abonnes)} abonnés` : null].filter(Boolean).join(" · ")}</span></span>
                    <span className="prop-tag createur">Créateur</span>
                  </>
                ) : (
                  <>
                    <span className="prop-ic mot"><Search size={17} /></span>
                    <span className="prop-txt"><b>{p.texte}</b><span>Les vidéos qui en parlent</span></span>
                    <span className="prop-tag">Sujet</span>
                  </>
                )}
              </li>
            ))}
            {enCours && <li className="prop-attente" aria-live="polite"><Loader2 size={15} className="spin" /> On cherche un créateur à ce nom…</li>}
            {!enCours && !props.length && <li className="prop-attente">Aucune chaîne YouTube à ce nom.</li>}
          </ul>
        )}
      </div>

      {erreur && <p className="barre-erreur" role="alert">{erreur}</p>}
      <div className="barre-bas">
        {!pastilles.length ? (
          <div className="essais">
            <span className="small">Essaie</span>
            {ESSAIS.map((x) => <button key={x} type="button" className="essai" onClick={() => { setTexte(x); setOuvert(true); champ.current?.focus(); }}>{x}</button>)}
          </div>
        ) : <span className="small">Ajoute autant de sujets et de créateurs que tu veux.</span>}
        {onAnnuler && <button type="button" className="lien-discret" onClick={onAnnuler}>Annuler</button>}
      </div>
    </form>
  );
}

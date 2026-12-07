"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Loader2, Search, X } from "lucide-react";
import { fmtNum } from "@/components/bits";
import { createursPour, type Createur } from "@/lib/fil";

// La niche en une seule barre : on tape un créateur ou un sujet. Les gros créateurs français sont proposés dès les
// premières lettres (« squee » → Squeezie) ; un créateur absent de la liste est cherché par son @ ; sinon, c'est un
// sujet. Entrée garde la première proposition ; chaque choix devient une pastille. Avec `auto`, chaque changement est
// enregistré tout de suite (en haut du fil) ; sinon, « Voir ce qui cartonne » enregistre le tout. Tout retirer efface la niche.

export type ChaineSuivie = { id: string; titre: string; avatar: string | null; handle: string | null };
export type Niche = { mots: string[]; chaines: ChaineSuivie[] };
type Pastille = { type: "mot"; texte: string } | ({ type: "chaine" } & ChaineSuivie);
type Proposition = { type: "mot"; texte: string } | ({ type: "chaine" } & Createur);

const MOTS_MAX = 5, CHAINES_MAX = 10;
/** Les exemples sous la barre : des créateurs (leur photo) puis des sujets, ajoutés d'un clic. */
const EXEMPLES_CREATEURS = ["@squeezie", "@amixem", "@inoxtag", "@michou", "@tiboinshape"];
const EXEMPLES_SUJETS = ["minecraft", "storytime", "musculation"];

/** Les gros créateurs, chargés une fois. */
let liste: Promise<Createur[]> | null = null;
const createurs = () => (liste ??= fetch("/api/createurs").then((r) => r.json()).then((j) => j.createurs ?? []).catch(() => { liste = null; return []; }));

/** La chaîne au @ tapé, demandée une seule fois par saisie (la même promesse sert à l'affichage et à Entrée). */
const recherches = new Map<string, Promise<Createur | null>>();
function chercher(q: string): Promise<Createur | null> {
  const cle = q.trim().toLowerCase();
  let p = recherches.get(cle);
  if (!p) {
    p = fetch(`/api/niche/chaine?q=${encodeURIComponent(q.trim())}`).then((r) => r.json()).then((j) => j.chaine ?? null).catch(() => null);
    recherches.set(cle, p);
  }
  return p;
}

const estLien = (s: string) => /youtube\.com|youtu\.be|^@/i.test(s.trim());

/** Les propositions pour une saisie, dans l'ordre : la première est celle qu'Entrée choisit. Les gros créateurs dont
 *  le nom commence ainsi d'abord ; puis le sujet ; puis la chaîne trouvée par son @ (en tête si on a tapé un @). */
function propositions(q: string, connus: Createur[], trouvee: Createur | null): Proposition[] {
  const proches: Proposition[] = createursPour(q, connus).map((c) => ({ type: "chaine", ...c }));
  const autre: Proposition[] = trouvee && !proches.some((p) => p.type === "chaine" && p.id === trouvee.id) ? [{ type: "chaine", ...trouvee }] : [];
  if (estLien(q)) return [...autre, ...proches];
  return [...proches, { type: "mot", texte: q.trim() }, ...autre];
}

export function BarreNiche({ initiale, onOk, onAnnuler, auto = false }: { initiale: Niche | null; onOk: (n: Niche) => void; onAnnuler?: () => void; auto?: boolean }) {
  const [pastilles, setPastilles] = useState<Pastille[]>(() => [
    ...(initiale?.chaines ?? []).map((c): Pastille => ({ type: "chaine", ...c })),
    ...(initiale?.mots ?? []).map((m): Pastille => ({ type: "mot", texte: m })),
  ]);
  const [texte, setTexte] = useState("");
  const [connus, setConnus] = useState<Createur[]>([]);
  const [trouvee, setTrouvee] = useState<{ pour: string; c: Createur | null } | null>(null);
  const [actif, setActif] = useState(0);
  const [ouvert, setOuvert] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const champ = useRef<HTMLInputElement>(null);

  useEffect(() => { createurs().then(setConnus); }, []);

  // Un créateur hors de la liste : cherché par son @ quand on arrête de taper (sauf si la liste en propose déjà).
  const q = texte.trim();
  const proches = createursPour(q, connus);
  const aChercher = q.length >= 3 && (estLien(q) || !proches.length);
  useEffect(() => {
    if (!aChercher) return;
    const t = setTimeout(() => { chercher(q).then((c) => setTrouvee({ pour: q, c })); }, 350);
    return () => clearTimeout(t);
  }, [q, aChercher]);
  const resultat = aChercher && trouvee?.pour === q ? trouvee.c : null;
  const enCours = aChercher && trouvee?.pour !== q;
  const props = q ? propositions(q, connus, resultat) : [];
  const actifSur = Math.min(actif, Math.max(0, props.length - 1));

  // Plusieurs changements de suite (on retire trois pastilles d'affilée) : seul le dernier compte. Les envois partent
  // l'un après l'autre et une réponse qui n'est plus la dernière est ignorée.
  const numero = useRef(0);
  const file = useRef<Promise<unknown>>(Promise.resolve());
  const delai = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Enregistre la niche ; rend false si c'est refusé. */
  const enregistrer = (tout: Pastille[]): Promise<boolean> => {
    const n = ++numero.current;
    setEnvoi(true);
    const envoi = file.current.then(async () => {
      if (n !== numero.current) return false;
      try {
        const mots = tout.flatMap((p) => (p.type === "mot" ? [p.texte] : []));
        const chaines = tout.flatMap((p) => (p.type === "chaine" ? [p.id] : []));
        const r = await fetch("/api/niche", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mots, chaines }) });
        const j = await r.json();
        if (n !== numero.current) return false;
        if (j.niche) { onOk(j.niche); return true; }
        setErreur(j.erreurs?.[0]?.raison ?? j.error ?? "Impossible d'enregistrer, réessaie.");
      } catch {
        if (n === numero.current) setErreur("Le serveur ne répond pas. Réessaie.");
      } finally {
        if (n === numero.current) setEnvoi(false);
      }
      return false;
    });
    file.current = envoi;
    return envoi;
  };

  /** Change les pastilles ; en mode `auto`, le fil se met à jour dès qu'on s'arrête de cliquer. */
  const changer = (nouvelles: Pastille[]) => {
    setErreur(null); setPastilles(nouvelles);
    if (!auto) return;
    if (delai.current) clearTimeout(delai.current);
    delai.current = setTimeout(() => { enregistrer(nouvelles); }, 450);
  };

  /** Les pastilles avec la proposition en plus (rien ne change si elle y est déjà), ou pourquoi c'est impossible. */
  const avec = (p: Proposition, base = pastilles): Pastille[] | string => {
    const nbMots = base.filter((x) => x.type === "mot").length;
    if (p.type === "mot") {
      if (!p.texte) return base;
      if (base.some((x) => x.type === "mot" && x.texte.toLowerCase() === p.texte.toLowerCase())) return base;
      if (nbMots >= MOTS_MAX) return `${MOTS_MAX} sujets au plus : retire-en un pour en ajouter un autre.`;
      return [...base, { type: "mot", texte: p.texte.slice(0, 40) }];
    }
    if (base.some((x) => x.type === "chaine" && x.id === p.id)) return base;
    if (base.length - nbMots >= CHAINES_MAX) return `${CHAINES_MAX} créateurs au plus : retire-en un pour en ajouter un autre.`;
    return [...base, { type: "chaine", id: p.id, titre: p.titre, avatar: p.avatar, handle: p.handle }];
  };
  /** Ajoute la proposition et vide le champ ; rend les pastilles à jour, ou null si ce n'était pas possible. */
  const ajouter = (p: Proposition, garder = false): Pastille[] | null => {
    const r = avec(p);
    if (typeof r === "string") { setErreur(r); return null; }
    setTexte(""); setActif(0); setOuvert(false);
    if (!garder) changer(r); else { setErreur(null); setPastilles(r); }
    champ.current?.focus();
    return r;
  };

  /** Ce qui est tapé, avec la proposition choisie (on attend la réponse de YouTube si elle n'est pas arrivée). */
  const valider = async (garder = false): Promise<Pastille[] | null> => {
    if (!q) return pastilles;
    // Hors @ et lien, la chaîne cherchée arrive en dernier : ce qui est déjà affiché ne bouge pas, pas besoin d'attendre.
    const choix = !estLien(q) && props[actifSur] ? props[actifSur] : propositions(q, connus, aChercher ? await chercher(q) : null)[actifSur];
    if (!choix) { setErreur(`Aucune chaîne YouTube trouvée pour « ${q} ».`); return null; }
    return ajouter(choix, garder);
  };

  const envoyer = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (envoi) return;
    if (delai.current) clearTimeout(delai.current);
    const tout = await valider(true);
    if (!tout) return;
    if (!tout.length) { setErreur("Tape le nom d'un créateur ou un sujet."); champ.current?.focus(); return; }
    await enregistrer(tout);
  };

  const touche = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && props.length) { e.preventDefault(); setOuvert(true); setActif((actifSur + 1) % props.length); }
    else if (e.key === "ArrowUp" && props.length) { e.preventDefault(); setActif((actifSur - 1 + props.length) % props.length); }
    else if (e.key === "Escape") setOuvert(false);
    else if (e.key === "Backspace" && !texte && pastilles.length) changer(pastilles.slice(0, -1));
    else if (e.key === "Enter" || (e.key === "," && q)) {
      e.preventDefault();
      if (!q) envoyer(); else valider();
    }
  };

  const exemplesCreateurs = EXEMPLES_CREATEURS.flatMap((h) => connus.filter((c) => c.handle?.toLowerCase() === h));
  const montrer = ouvert && q.length > 0;
  return (
    <form className={`barre-zone${auto ? " compacte" : ""}`} onSubmit={envoyer} role="search">
      <div className={`barre${montrer ? " ouverte" : ""}`} onClick={() => champ.current?.focus()}>
        <Search size={20} className="barre-loupe" aria-hidden />
        <div className="barre-contenu">
          {pastilles.map((p, i) => (
            <span key={p.type === "mot" ? `m:${p.texte}` : `c:${p.id}`} className={`pastille ${p.type}`}>
              {p.type === "chaine" ? (p.avatar ? <img src={p.avatar} alt="" referrerPolicy="no-referrer" /> : <span className="pastille-ini">{p.titre[0]}</span>) : <Search size={13} aria-hidden />}
              {p.type === "chaine" ? p.titre : p.texte}
              <button type="button" aria-label={`Retirer ${p.type === "chaine" ? p.titre : p.texte}`} onClick={(e) => { e.stopPropagation(); changer(pastilles.filter((_, k) => k !== i)); }}><X size={13} /></button>
            </span>
          ))}
          <input ref={champ} value={texte} autoFocus={!auto} autoComplete="off" spellCheck={false} enterKeyHint="search"
            role="combobox" aria-expanded={montrer} aria-controls="barre-props" aria-label="Un créateur ou un sujet"
            aria-activedescendant={montrer && props.length ? `barre-prop-${actifSur}` : undefined}
            placeholder={pastilles.length ? "Ajoute un créateur ou un sujet…" : "Squeezie, Amixem, minecraft…"}
            onChange={(e) => { setTexte(e.target.value.replace(/,$/, "")); setActif(0); setOuvert(true); setErreur(null); }}
            onKeyDown={touche} onFocus={() => setOuvert(true)} onBlur={() => setTimeout(() => setOuvert(false), 150)} />
        </div>
        {(!auto || q) && (
          <button className="barre-go" disabled={envoi} aria-label={auto ? "Ajouter" : "Voir ce qui cartonne"}>
            <span className="barre-go-txt">{auto ? "Ajouter" : envoi ? "On cherche…" : "Voir ce qui cartonne"}</span>
            <span className="barre-go-rond">{envoi ? <Loader2 size={18} className="spin" /> : <ArrowUpRight size={19} strokeWidth={2.4} />}</span>
          </button>
        )}
        {auto && envoi && !q && <Loader2 size={18} className="spin barre-maj" aria-label="Mise à jour" />}

        {montrer && (
          <ul id="barre-props" className="barre-props" role="listbox" aria-label="Propositions">
            {props.map((p, i) => (
              <li key={p.type === "mot" ? "mot" : p.id} id={`barre-prop-${i}`} role="option" aria-selected={i === actifSur}
                className={i === actifSur ? "on" : undefined} onMouseEnter={() => setActif(i)}
                onMouseDown={(e) => { e.preventDefault(); ajouter(p); }}>
                {p.type === "chaine" ? (
                  <>
                    {p.avatar ? <img src={p.avatar} alt="" referrerPolicy="no-referrer" className="prop-ic" /> : <span className="prop-ic">{p.titre[0]}</span>}
                    <span className="prop-txt"><b>{p.titre}</b><span>{p.abonnes ? `${fmtNum(p.abonnes)} abonnés · ses vidéos` : "ses vidéos"}</span></span>
                    <span className="prop-tag createur">Créateur</span>
                  </>
                ) : (
                  <>
                    <span className="prop-ic mot"><Search size={17} /></span>
                    <span className="prop-txt"><b>{p.texte}</b><span>{pastilles.some((x) => x.type === "chaine") ? "Seulement leurs vidéos qui en parlent" : "Les vidéos qui en parlent"}</span></span>
                    <span className="prop-tag">Sujet</span>
                  </>
                )}
              </li>
            ))}
            {enCours && <li className="prop-attente" aria-live="polite"><Loader2 size={15} className="spin" /> On cherche la chaîne…</li>}
          </ul>
        )}
      </div>

      {erreur && <p className="barre-erreur" role="alert">{erreur}</p>}
      {!auto && (
        <div className="barre-bas">
          <div className="exemples">
            {exemplesCreateurs.filter((c) => !pastilles.some((p) => p.type === "chaine" && p.id === c.id)).map((c) => (
              <button key={c.id} type="button" className="exemple" onClick={() => ajouter({ type: "chaine", ...c })}>
                {c.avatar && <img src={c.avatar} alt="" referrerPolicy="no-referrer" />}{c.titre}
              </button>
            ))}
            {EXEMPLES_SUJETS.filter((x) => !pastilles.some((p) => p.type === "mot" && p.texte === x)).map((x) => (
              <button key={x} type="button" className="exemple sujet" onClick={() => ajouter({ type: "mot", texte: x })}><Search size={13} aria-hidden />{x}</button>
            ))}
          </div>
          {pastilles.length > 0 && <p className="barre-aide">Un créateur : ses vidéos qui cartonnent. Un sujet en plus : seulement celles qui en parlent.</p>}
          {onAnnuler && <button type="button" className="lien-discret" onClick={onAnnuler}>Annuler</button>}
        </div>
      )}
    </form>
  );
}

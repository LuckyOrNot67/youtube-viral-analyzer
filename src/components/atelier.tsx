"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { siDeconnecte } from "@/components/session";

// L'atelier : la création du Short (lancée puis suivie jusqu'au fichier
// prêt) et la légende à copier.

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = siDeconnecte(await fetch(url, init));
  const j = await r.json().catch(() => ({ error: "Réponse illisible." }));
  if (!r.ok) throw new Error(j.error ?? "Erreur.");
  return j as T;
}

/** Vertical : le montage auto (le cadre passe sur celui qui parle). Horizontal : l'image entière. */
export type Rendu = "vertical" | "horizontal";
/** Ce qu'il faut pour créer un Short : le passage, son titre et le rendu choisi. */
export type Demande = { start: number; end: number; titre: string; rendu: Rendu };
export type Job = { etat: "attente" | "telechargement" | "montage" | "pret" | "erreur"; progression: number; erreur: string | null };

/** Lance la création du Short et suit sa progression jusqu'au fichier prêt (ou à l'erreur). */
export function useShort(videoId: string, demande: Demande) {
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

  return { id: job?.id ?? null, job: job?.j ?? null, erreur: err ?? job?.j.erreur ?? null };
}

/** La légende à poster (description et hashtags), copiée d'un clic. */
export function CopierLegende({ texte }: { texte: string }) {
  const [copie, setCopie] = useState(false);
  const copier = () => navigator.clipboard.writeText(texte).then(() => { setCopie(true); setTimeout(() => setCopie(false), 1500); }).catch(() => {});
  return <button className="btn sm ghost" onClick={copier} aria-label="Copier la légende">{copie ? <><Check size={15} /> Copiée</> : <><Copy size={15} /> Copier</>}</button>;
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, CreditCard, Film, LogOut, UserRound } from "lucide-react";

/** Le pseudo affiché : le début de l'email (« lucas » pour lucas@…). */
export const pseudoDe = (email: string) => {
  const p = email.split("@")[0].replace(/[._-]+/g, " ").trim();
  return p ? p[0].toUpperCase() + p.slice(1) : email;
};

/** Le profil en haut à droite : l'initiale et le pseudo ; un clic ouvre le menu (compte, abonnement, Shorts, sortie). */
export function MenuProfil({ email }: { email: string }) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ouvert) return;
    const dehors = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOuvert(false); };
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("mousedown", dehors); document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", dehors); document.removeEventListener("keydown", echap); };
  }, [ouvert]);
  const sortir = async () => {
    await fetch("/api/compte/deconnexion", { method: "POST" });
    router.replace("/"); router.refresh();
  };
  const pseudo = pseudoDe(email);
  return (
    <div className="mp" ref={ref}>
      <button className="mp-btn" aria-haspopup="menu" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}>
        <span className="mp-av">{pseudo[0]}</span>
        <span className="mp-nom">{pseudo}</span>
        <ChevronDown size={16} className="mp-chev" />
      </button>
      {ouvert && (
        <div className="mp-menu" role="menu" onClick={() => setOuvert(false)}>
          <div className="mp-tete"><b>{pseudo}</b><span>{email}</span></div>
          <Link role="menuitem" href="/profil"><UserRound size={16} /> Mon compte</Link>
          <Link role="menuitem" href="/profil?onglet=abonnement"><CreditCard size={16} /> Mon abonnement</Link>
          <Link role="menuitem" href="/profil?onglet=shorts"><Film size={16} /> Mes Shorts</Link>
          <button role="menuitem" onClick={sortir}><LogOut size={16} /> Se déconnecter</button>
        </div>
      )}
    </div>
  );
}

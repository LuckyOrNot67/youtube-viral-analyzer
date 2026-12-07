import Link from "next/link";
import { UserRound } from "lucide-react";
import { compteActuel } from "@/lib/http";

/** En haut à droite : le profil (l'initiale de l'email), ou « Connexion ». */
export async function ProfilBouton() {
  const c = await compteActuel().catch(() => null);
  if (!c) return <Link href="/connexion?suite=%2Fprofil" className="profil-btn" aria-label="Se connecter"><UserRound size={19} /></Link>;
  return <Link href="/profil" className="profil-btn on" aria-label="Mon profil" title={c.email}>{c.email[0].toUpperCase()}</Link>;
}

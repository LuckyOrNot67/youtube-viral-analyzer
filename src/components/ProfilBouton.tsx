import Link from "next/link";
import { compteActuel } from "@/lib/http";
import { MenuProfil } from "./MenuProfil";

/** En haut à droite : « S'abonner » (sans abonnement) et le profil avec son menu ; sinon « Se connecter ». */
export async function ProfilBouton() {
  const c = await compteActuel().catch(() => null);
  if (!c) return <Link href="/connexion?suite=%2Fprofil" className="btn sm ghost">Se connecter</Link>;
  return (
    <div className="row" style={{ gap: 10 }}>
      {!c.formule && <Link href="/profil?onglet=abonnement" className="tb-abo">S&apos;abonner</Link>}
      <MenuProfil email={c.email} />
    </div>
  );
}

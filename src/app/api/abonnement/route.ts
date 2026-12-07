import { NextResponse } from "next/server";
import * as z from "zod/v4";
import { abonner, FORMULES, paiementBranche, resilier } from "@/lib/compte";
import { compteRequis, fail, UserError } from "@/lib/http";

export const runtime = "nodejs";

const Body = z.object({ formule: z.enum(FORMULES), periode: z.enum(["mois", "annee"]) });

/** Choisir une offre. Tant que le paiement (Whop) n'est pas branché, l'offre s'active sans payer : c'est le mode
 *  test, annoncé à l'écran. Une fois Whop branché, ce sera son retour de paiement qui activera l'offre. */
export async function POST(req: Request) {
  try {
    const c = await compteRequis();
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new UserError("Offre inconnue.");
    if (paiementBranche()) throw new UserError("Le paiement passe par la page de paiement.", 409);
    abonner(c.id, b.data.formule, b.data.periode);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

/** Arrêter l'abonnement (mode test). */
export async function DELETE() {
  try {
    const c = await compteRequis();
    if (paiementBranche()) throw new UserError("L'abonnement se gère depuis la page de paiement.", 409);
    resilier(c.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

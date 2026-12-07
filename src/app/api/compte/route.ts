import { NextResponse } from "next/server";
import { offres, paiementBranche } from "@/lib/compte";
import { compteActuel, fail } from "@/lib/http";

export const runtime = "nodejs";

/** Le compte connecté (null sinon), les offres et si le paiement est branché. */
export async function GET() {
  try {
    const c = await compteActuel();
    return NextResponse.json({ compte: c && { email: c.email, formule: c.formule, periode: c.periode }, offres: offres(), paiement: paiementBranche() });
  } catch (e) {
    return fail(e);
  }
}

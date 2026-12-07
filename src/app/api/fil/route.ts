import { NextResponse } from "next/server";
import { filDe, nicheDe } from "@/lib/niche";
import { fail, UserError, compteRequis } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Le fil de la personne : ce qui perce en ce moment dans sa niche, du plus viral au moins viral. */
export async function GET() {
  try {
    const niche = nicheDe((await compteRequis()).id);
    if (!niche) throw new UserError("Choisis d'abord ta niche.", 404);
    return NextResponse.json(await filDe(niche));
  } catch (e) {
    return fail(e);
  }
}

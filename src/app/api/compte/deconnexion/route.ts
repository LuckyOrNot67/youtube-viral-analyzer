import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { fermerSession } from "@/lib/compte";
import { fail, SESSION } from "@/lib/http";

export const runtime = "nodejs";

export async function POST() {
  try {
    const token = (await cookies()).get(SESSION)?.value;
    if (token) fermerSession(token);
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(SESSION);
    return res;
  } catch (e) {
    return fail(e);
  }
}

import { NextResponse, type NextRequest } from "next/server";

// Les résultats, les vidéos, les Shorts et le profil demandent d'être connecté : sans session, on passe par la
// connexion, qui ramène ensuite à la page demandée. (La session elle-même est vérifiée par chaque API.)
export function middleware(req: NextRequest) {
  if (req.cookies.get("cf_session")?.value) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = "/connexion";
  url.search = `?suite=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/resultats", "/video/:path*", "/profil"] };

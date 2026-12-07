/** Session expirée (réponse 401) : on passe par la connexion, qui ramène ici ensuite. */
export function siDeconnecte(r: Response): Response {
  if (r.status === 401 && typeof window !== "undefined") window.location.href = `/connexion?suite=${encodeURIComponent(window.location.pathname)}`;
  return r;
}

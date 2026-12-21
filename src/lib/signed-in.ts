import "server-only";
import { cookies } from "next/headers";
import { authEnabled, readSession, SESSION_COOKIE } from "./session";
import { sessionVersion } from "./users";

/**
 * Vrai si la personne qui affiche la page est connectée à un compte de l'équipe (même règle que le proxy).
 * Sans connexion exigée (développement sur ton PC), tout le monde est considéré comme connecté.
 */
export async function isSignedIn(): Promise<boolean> {
  if (!authEnabled()) return true;
  const s = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  return Boolean(s && sessionVersion(s.userId) === s.version);
}

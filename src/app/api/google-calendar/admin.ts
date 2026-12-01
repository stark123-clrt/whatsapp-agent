import { requireAdmin } from "@/lib/auth";
import { authEnabled } from "@/lib/session";

/** Vrai si la personne connectée est administrateur (ou si la connexion est désactivée, en local). */
export async function adminCheck(): Promise<boolean> {
  if (!authEnabled()) return true;
  try {
    await requireAdmin();
    return true;
  } catch {
    return false;
  }
}

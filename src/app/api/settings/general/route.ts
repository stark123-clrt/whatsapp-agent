import type { NextRequest } from "next/server";
import { authErrorResponse, requireAdmin } from "@/lib/auth";
import { authEnabled } from "@/lib/session";
import { getGeneral, saveGeneral, type GeneralSettings } from "@/lib/general-settings";

export async function GET() {
  return Response.json(getGeneral());
}

// Réglages de tout l'espace : réservé aux administrateurs.
export async function PUT(req: NextRequest) {
  try {
    if (authEnabled()) await requireAdmin(); // en local sans comptes : pas de contrôle
    const b = (await req.json().catch(() => ({}))) as Partial<GeneralSettings>;
    return Response.json(saveGeneral(b));
  } catch (err) {
    return authErrorResponse(err);
  }
}

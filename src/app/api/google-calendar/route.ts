import type { NextRequest } from "next/server";
import { gcalDisconnect, gcalStatus, pushUpcoming, refreshBusy, saveGcalSettings } from "@/lib/google-calendar";
import { adminCheck } from "./admin";

const denied = () => Response.json({ error: "Réservé aux administrateurs de l'espace." }, { status: 403 });

export async function GET() {
  return Response.json(gcalStatus());
}

/** Réglages : envoyer les rendez-vous dans Google, bloquer les créneaux occupés. */
export async function PATCH(req: NextRequest) {
  if (!(await adminCheck())) return denied();
  try {
    saveGcalSettings((await req.json().catch(() => ({}))) as { push?: boolean; blockBusy?: boolean });
    return Response.json(gcalStatus());
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Enregistrement impossible" }, { status: 400 });
  }
}

/** Synchroniser maintenant : relit les occupations et envoie les rendez-vous manquants. */
export async function POST() {
  if (!(await adminCheck())) return denied();
  await refreshBusy();
  const pushed = await pushUpcoming();
  return Response.json({ ...gcalStatus(), pushed });
}

export async function DELETE() {
  if (!(await adminCheck())) return denied();
  await gcalDisconnect();
  return Response.json(gcalStatus());
}

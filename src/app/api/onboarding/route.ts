import { connection, type NextRequest } from "next/server";
import { getOnboarding, saveOnboarding, shouldAutoOpen } from "@/lib/onboarding";
import type { OnboardingState } from "@/lib/onboarding-flow";

// Assistant de configuration : état enregistré et ouverture automatique.
export async function GET() {
  await connection();
  return Response.json({ state: getOnboarding(), autoOpen: shouldAutoOpen() });
}

export async function PUT(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Partial<OnboardingState>;
  // Le type de rendez-vous créé au lancement appartient au serveur : une page restée ouverte ne l'efface pas.
  const eventTypeId = getOnboarding().answers.eventTypeId;
  if (body.answers && typeof body.answers === "object" && body.answers.eventTypeId === undefined && eventTypeId !== undefined) {
    body.answers = { ...body.answers, eventTypeId };
  }
  return Response.json({ state: saveOnboarding(body) });
}

// « Recommencer » : repart de zéro mais garde l'agent déjà créé (jamais supprimé ici).
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { action?: string };
  if (body.action !== "restart") return Response.json({ error: "Action inconnue" }, { status: 400 });
  return Response.json({ state: saveOnboarding({ agentId: null, step: "sector", answers: {} }) });
}

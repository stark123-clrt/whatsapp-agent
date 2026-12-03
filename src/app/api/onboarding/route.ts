import { connection, type NextRequest } from "next/server";
import { getOnboarding, saveOnboarding, shouldAutoOpen } from "@/lib/onboarding";
import type { OnboardingState } from "@/lib/onboarding-flow";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

// Assistant de configuration : état enregistré et ouverture automatique.
export async function GET() {
  await connection();
  return Response.json({ state: getOnboarding(), autoOpen: shouldAutoOpen() });
}

export async function PUT(req: NextRequest) {
  const raw: unknown = await req.json().catch(() => null);
  if (!isObject(raw)) return Response.json({ error: "Requête invalide." }, { status: 400 });
  const body = raw as Partial<OnboardingState>;
  // Le type de rendez-vous créé au lancement appartient au serveur : celui envoyé par la page est ignoré,
  // et une page restée ouverte n'efface pas celui du serveur.
  if (isObject(body.answers)) {
    const answers = { ...body.answers };
    delete answers.eventTypeId;
    const eventTypeId = getOnboarding().answers.eventTypeId;
    body.answers = eventTypeId !== undefined ? { ...answers, eventTypeId } : answers;
  }
  return Response.json({ state: saveOnboarding(body) });
}

// « Recommencer » : repart de zéro mais garde l'agent déjà créé (jamais supprimé ici).
export async function POST(req: NextRequest) {
  const raw: unknown = await req.json().catch(() => null);
  if (!isObject(raw)) return Response.json({ error: "Requête invalide." }, { status: 400 });
  if (raw.action !== "restart") return Response.json({ error: "Action inconnue" }, { status: 400 });
  return Response.json({ state: saveOnboarding({ agentId: null, step: "sector", answers: {}, done: false }) });
}

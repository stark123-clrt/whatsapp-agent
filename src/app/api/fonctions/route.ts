import { connection, type NextRequest } from "next/server";
import { cleanDef, createFunction, listFunctions, signingSettings } from "@/lib/custom-functions";
import { listAgents } from "@/lib/kb";

// Fonctions personnalisées de l'espace, agents (pour savoir qui les utilise) et réglage de signature.
export async function GET() {
  await connection();
  const signing = signingSettings();
  return Response.json({
    functions: listFunctions(),
    agents: listAgents().map((a) => ({ id: a.id, name: a.name })),
    signing: { enabled: signing.enabled, secret: signing.secret },
  });
}

// « Créer la fonction ».
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  try {
    return Response.json({ function: createFunction(cleanDef(body)) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Définition invalide." }, { status: 400 });
  }
}

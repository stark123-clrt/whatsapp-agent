import type { NextRequest } from "next/server";
import { cleanDef, runFunction } from "@/lib/custom-functions";

// « Exécuter le test » : lance la requête telle que configurée (même non enregistrée) et montre la vraie réponse.
export async function POST(req: NextRequest) {
  const { def, args } = ((await req.json().catch(() => ({}))) ?? {}) as { def?: unknown; args?: Record<string, unknown> };
  let clean;
  try {
    clean = cleanDef(def);
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Définition invalide." }, { status: 400 });
  }
  const r = await runFunction(clean, args && typeof args === "object" ? args : {}, { agent: null, jid: null, test: true });
  return Response.json(r);
}

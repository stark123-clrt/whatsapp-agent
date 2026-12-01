import type { NextRequest } from "next/server";
import { createAutomation, duplicateAutomation, listAutomations, type AutomationInput } from "@/lib/automations";

export async function GET() {
  return Response.json({ automations: listAutomations() });
}

/** Crée une automatisation (vide, à partir d'un schéma, ou copie d'une autre avec duplicateOf). */
export async function POST(req: NextRequest) {
  try {
    const b = (await req.json().catch(() => ({}))) as AutomationInput & { duplicateOf?: number };
    return Response.json({ automation: b.duplicateOf ? duplicateAutomation(Number(b.duplicateOf)) : createAutomation(b) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Création impossible" }, { status: 400 });
  }
}

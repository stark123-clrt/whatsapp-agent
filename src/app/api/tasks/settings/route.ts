import type { NextRequest } from "next/server";
import { saveStages, saveTypes } from "@/lib/tasks";

// Listes modifiables du tableau : { stages: [...] } ou { types: [...] }.
export async function PUT(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { stages?: Parameters<typeof saveStages>[0]; types?: Parameters<typeof saveTypes>[0] };
  try {
    if (b.stages) return Response.json({ stages: saveStages(b.stages) });
    if (b.types) return Response.json({ types: saveTypes(b.types) });
    return Response.json({ error: "Rien à enregistrer" }, { status: 400 });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Enregistrement impossible" }, { status: 400 });
  }
}

import type { NextRequest } from "next/server";
import { CATEGORY_LABEL, listErrors, openErrorCount, setResolved } from "@/lib/error-log";

// Journal des erreurs : ?category=canaux&status=open|resolved|all  (ou ?count=1 pour le badge du menu)
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  if (q.get("count")) return Response.json({ open: openErrorCount() });
  const status = (q.get("status") as "open" | "resolved" | "all" | null) ?? "all";
  return Response.json({ errors: listErrors({ category: q.get("category") || undefined, status }), categories: CATEGORY_LABEL });
}

// Marque une erreur (ou toutes) comme réglée : { id: number | "all", resolved: boolean }
export async function PATCH(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { id?: number | "all"; resolved?: boolean };
  if (b.id !== "all" && !Number.isInteger(b.id)) return Response.json({ error: "Requête invalide" }, { status: 400 });
  setResolved(b.id as number | "all", b.resolved !== false);
  return Response.json({ ok: true });
}

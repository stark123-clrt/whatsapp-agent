import type { NextRequest } from "next/server";
import { cleanDef, deleteFunction, getFunction, recentCalls, updateFunction } from "@/lib/custom-functions";

type Ctx = RouteContext<"/api/fonctions/[id]">;

// Une fonction et ses derniers appels.
export async function GET(_req: NextRequest, ctx: Ctx) {
  const id = Number((await ctx.params).id);
  const fn = getFunction(id);
  if (!fn) return Response.json({ error: "Fonction introuvable" }, { status: 404 });
  return Response.json({ function: fn, calls: recentCalls(id) });
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const id = Number((await ctx.params).id);
  if (!getFunction(id)) return Response.json({ error: "Fonction introuvable" }, { status: 404 });
  try {
    return Response.json({ function: updateFunction(id, cleanDef(await req.json().catch(() => null))) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Définition invalide." }, { status: 400 });
  }
}

// Supprime la fonction : les agents qui l'utilisaient ne peuvent plus l'appeler.
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const id = Number((await ctx.params).id);
  if (!getFunction(id)) return Response.json({ error: "Fonction introuvable" }, { status: 404 });
  deleteFunction(id);
  return Response.json({ ok: true });
}

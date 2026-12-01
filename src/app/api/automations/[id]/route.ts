import type { NextRequest } from "next/server";
import { deleteAutomation, getAutomation, updateAutomation, type AutomationInput } from "@/lib/automations";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/automations/[id]">) {
  const a = getAutomation(Number((await ctx.params).id));
  return a ? Response.json({ automation: a }) : Response.json({ error: "Automatisation introuvable" }, { status: 404 });
}

export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/automations/[id]">) {
  try {
    return Response.json({ automation: updateAutomation(Number((await ctx.params).id), (await req.json().catch(() => ({}))) as AutomationInput) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Enregistrement impossible" }, { status: 400 });
  }
}

export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/automations/[id]">) {
  deleteAutomation(Number((await ctx.params).id));
  return Response.json({ ok: true });
}

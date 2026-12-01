import type { NextRequest } from "next/server";
import { runManually } from "@/lib/automations";

/** Exécution manuelle : test (simulation, rien n'est envoyé) ou pour de vrai, pour un contact choisi. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/automations/[id]/run">) {
  try {
    const b = (await req.json().catch(() => ({}))) as { jid?: string | null; test?: boolean; text?: string };
    const data = b.text ? { text: b.text, message: { text: b.text, sender: "contact" } } : undefined;
    return Response.json({ runId: runManually(Number((await ctx.params).id), { jid: b.jid ?? null, test: b.test !== false, data }) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Exécution impossible" }, { status: 400 });
  }
}

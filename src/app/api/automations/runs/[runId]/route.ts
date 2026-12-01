import type { NextRequest } from "next/server";
import { cancelRun, getRun, replayRun } from "@/lib/automations";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/automations/runs/[runId]">) {
  const r = getRun(Number((await ctx.params).runId));
  return r ? Response.json({ run: r }) : Response.json({ error: "Exécution introuvable" }, { status: 404 });
}

/** action : « cancel » (arrête une exécution en attente) ou « replay » / « replay-test » (relance avec les mêmes données). */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/automations/runs/[runId]">) {
  try {
    const id = Number((await ctx.params).runId);
    const { action } = (await req.json().catch(() => ({}))) as { action?: string };
    if (action === "cancel") {
      cancelRun(id);
      return Response.json({ ok: true });
    }
    return Response.json({ runId: replayRun(id, action === "replay-test") });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Action impossible" }, { status: 400 });
  }
}

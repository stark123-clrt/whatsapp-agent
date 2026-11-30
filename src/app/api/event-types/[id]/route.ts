import type { NextRequest } from "next/server";
import { deleteEventType, saveEventType, type EventTypeInput } from "@/lib/appointments";

export async function PUT(req: NextRequest, ctx: RouteContext<"/api/event-types/[id]">) {
  try {
    return Response.json({ type: saveEventType(Number((await ctx.params).id), (await req.json().catch(() => ({}))) as EventTypeInput) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Modification impossible" }, { status: 400 });
  }
}

export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/event-types/[id]">) {
  try {
    deleteEventType(Number((await ctx.params).id));
    return Response.json({ ok: true });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Suppression impossible" }, { status: 400 });
  }
}

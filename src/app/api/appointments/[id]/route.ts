import type { NextRequest } from "next/server";
import { deleteAppointment, updateAppointment, type ApptStatus } from "@/lib/appointments";

// Change le statut, déplace ou annote un rendez-vous.
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/appointments/[id]">) {
  const id = Number((await ctx.params).id);
  const b = (await req.json().catch(() => ({}))) as { status?: ApptStatus; startAt?: number; notes?: string | null; force?: boolean };
  try {
    return Response.json({ appointment: updateAppointment(id, b) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Modification impossible" }, { status: 400 });
  }
}

export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/appointments/[id]">) {
  deleteAppointment(Number((await ctx.params).id));
  return Response.json({ ok: true });
}

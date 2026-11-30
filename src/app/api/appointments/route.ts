import type { NextRequest } from "next/server";
import { bookAppointment, listAppointments, listEventTypes } from "@/lib/appointments";
import { listChats } from "@/lib/db";

// Liste des rendez-vous (+ types et contacts pour les formulaires).
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const from = Number(q.get("from")) || 0;
  const to = Number(q.get("to")) || 8.64e15;
  const contacts = listChats()
    .filter((c) => !c.spam)
    .slice(0, 500)
    .map((c) => ({ jid: c.jid, name: c.customName ?? c.name ?? (c.phone ? `+${c.phone}` : c.jid), phone: c.phone, channel: c.channel }));
  return Response.json({ appointments: listAppointments({ from, to }), types: listEventTypes(), contacts, now: Date.now() });
}

// Rendez-vous pris à la main par l'équipe.
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { typeId?: number; startAt?: number; jid?: string | null; name?: string; phone?: string; email?: string; notes?: string; force?: boolean };
  if (!Number.isInteger(b.typeId) || !Number.isFinite(b.startAt)) return Response.json({ error: "Choisis un type et un créneau." }, { status: 400 });
  if (!b.jid && !b.name?.trim()) return Response.json({ error: "Indique le contact." }, { status: 400 });
  try {
    return Response.json({ appointment: bookAppointment({ ...b, typeId: b.typeId!, startAt: b.startAt!, source: "manual" }) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Réservation impossible" }, { status: 400 });
  }
}

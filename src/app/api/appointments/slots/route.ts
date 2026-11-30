import type { NextRequest } from "next/server";
import { addDays, freeSlots, getEventType, todayParis } from "@/lib/appointments";

// Créneaux libres d'un type : ?typeId=1&from=AAAA-MM-JJ&days=7&ignore=<id du rendez-vous déplacé>
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const t = getEventType(Number(q.get("typeId")));
  if (!t) return Response.json({ error: "Type introuvable" }, { status: 404 });
  const from = /^\d{4}-\d{2}-\d{2}$/.test(q.get("from") ?? "") ? q.get("from")! : todayParis();
  const days = Math.min(62, Math.max(1, Number(q.get("days")) || 7));
  return Response.json({ slots: freeSlots(t, from, addDays(from, days - 1), { ignoreId: Number(q.get("ignore")) || undefined }) });
}

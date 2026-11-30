import type { NextRequest } from "next/server";
import { addDays, bookAppointment, eventTypeBySlug, freeSlots, MEETING_LABEL, todayParis } from "@/lib/appointments";
import { db } from "@/lib/db";

/**
 * Page de réservation publique (sans compte) : infos du type et créneaux libres (GET), réservation (POST).
 * Seuls les types actifs dont la page publique est activée répondent.
 */

function publicType(slug: string) {
  const t = eventTypeBySlug(slug);
  return t && t.active && t.publicPage ? t : null;
}

export async function GET(req: NextRequest, ctx: RouteContext<"/api/public/booking/[slug]">) {
  const t = publicType((await ctx.params).slug);
  if (!t) return Response.json({ error: "Page de réservation introuvable" }, { status: 404 });
  const q = req.nextUrl.searchParams.get("from");
  const from = q && /^\d{4}-\d{2}-\d{2}$/.test(q) && q >= todayParis() ? q : todayParis();
  return Response.json({
    type: { name: t.name, description: t.description, duration: t.duration, meeting: MEETING_LABEL[t.meeting], location: t.meeting === "in_person" ? t.location : "", offerOnly: t.offerOnly, horizon: t.horizon },
    slots: freeSlots(t, from, addDays(from, 13)).map((s) => ({ start: s.start, day: s.day, time: s.time })),
    today: todayParis(),
  });
}

const g = globalThis as typeof globalThis & { __bookingHits?: Map<string, number[]> };

export async function POST(req: NextRequest, ctx: RouteContext<"/api/public/booking/[slug]">) {
  const t = publicType((await ctx.params).slug);
  if (!t) return Response.json({ error: "Page de réservation introuvable" }, { status: 404 });
  // Anti-abus : 5 réservations par heure et par adresse IP.
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  g.__bookingHits ??= new Map();
  const hits = (g.__bookingHits.get(ip) ?? []).filter((x) => x > Date.now() - 3_600_000);
  if (hits.length >= 5) return Response.json({ error: "Trop de réservations depuis cette connexion. Réessaie plus tard." }, { status: 429 });

  const b = (await req.json().catch(() => ({}))) as { name?: string; phone?: string; email?: string; startAt?: number; notes?: string };
  const name = b.name?.trim().slice(0, 100);
  let phone = (b.phone ?? "").replace(/\D/g, "");
  if (/^0\d{9}$/.test(phone)) phone = `33${phone.slice(1)}`; // numéro français saisi « 06… »
  const email = b.email?.trim().slice(0, 200) || null;
  if (!name) return Response.json({ error: "Indique ton nom." }, { status: 400 });
  if (!phone && !email) return Response.json({ error: "Indique ton téléphone ou ton e-mail." }, { status: 400 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ error: "E-mail invalide." }, { status: 400 });
  if (phone && (phone.length < 8 || phone.length > 15)) return Response.json({ error: "Numéro de téléphone invalide." }, { status: 400 });
  if (!Number.isFinite(b.startAt)) return Response.json({ error: "Choisis un créneau." }, { status: 400 });

  // Contact déjà connu sur WhatsApp : le rendez-vous est rattaché à sa discussion (rappels possibles).
  const chat = phone ? (db.prepare(`SELECT jid FROM chats WHERE phone = ? AND channel = 'whatsapp' LIMIT 1`).get(phone) as { jid: string } | undefined) : undefined;
  try {
    const a = bookAppointment({ typeId: t.id, startAt: b.startAt!, jid: chat?.jid ?? null, name, phone: phone || null, email, notes: b.notes?.slice(0, 500) ?? null, source: "page" });
    g.__bookingHits.set(ip, [...hits, Date.now()]);
    return Response.json({ ok: true, status: a.status, startAt: a.startAt });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Réservation impossible" }, { status: 400 });
  }
}

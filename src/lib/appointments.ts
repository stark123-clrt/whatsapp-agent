import "server-only";

import { randomBytes } from "node:crypto";
import { db, getChat } from "./db";
import { emitAuto } from "./automation-bus";
import { gcalBusy } from "./google-calendar";

/**
 * Rendez-vous : types d'événements (durée, horaires, préavis, capacité…), calcul des créneaux libres,
 * réservations (par l'IA dans la conversation, à la main, ou via la page publique) et rappels.
 * Toutes les heures sont celles de Paris.
 */

db.exec(`
  CREATE TABLE IF NOT EXISTS event_types (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT 'blue',
    calendar TEXT NOT NULL DEFAULT '',
    meeting TEXT NOT NULL DEFAULT 'in_person',
    location TEXT NOT NULL DEFAULT '',
    duration INTEGER NOT NULL DEFAULT 30,
    notice INTEGER NOT NULL DEFAULT 240,
    horizon INTEGER NOT NULL DEFAULT 28,
    buffer_before INTEGER NOT NULL DEFAULT 0,
    buffer_after INTEGER NOT NULL DEFAULT 0,
    capacity INTEGER NOT NULL DEFAULT 1,
    weekly TEXT NOT NULL,
    overrides TEXT NOT NULL DEFAULT '{}',
    offer_only INTEGER NOT NULL DEFAULT 0,
    email_contact INTEGER NOT NULL DEFAULT 1,
    reminders INTEGER NOT NULL DEFAULT 1,
    public_page INTEGER NOT NULL DEFAULT 0,
    slug TEXT NOT NULL UNIQUE,
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type_id INTEGER NOT NULL,
    jid TEXT,
    name TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    start_at INTEGER NOT NULL,
    end_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'confirmed',
    source TEXT NOT NULL DEFAULT 'manual',
    notes TEXT,
    reminded_day INTEGER NOT NULL DEFAULT 0,
    reminded_hour INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS appointments_start ON appointments (start_at);
  CREATE INDEX IF NOT EXISTS appointments_jid ON appointments (jid);
`);
// Google Agenda : identifiant de l'événement créé et lien Google Meet.
for (const col of ["google_event_id TEXT", "meet_url TEXT"]) {
  try {
    db.exec(`ALTER TABLE appointments ADD COLUMN ${col}`);
  } catch {}
}

// ---------- Heure de Paris ----------

const TZ = "Europe/Paris";
export const todayParis = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(Date.now());
export const dayOf = (ts: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(ts);
export const hmOf = (ts: number) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(ts);

/** Décalage de Paris (en minutes) à un instant donné. */
function offsetAt(ts: number) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(ts)
      .map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  return Math.round((asUtc - Math.floor(ts / 60_000) * 60_000) / 60_000);
}

/** « 2026-12-01 » + « 09:30 » (heure de Paris) → horodatage. */
export function parisTs(day: string, hm: string): number {
  const [y, m, d] = day.split("-").map(Number);
  const [h, min] = hm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, min);
  return guess - offsetAt(guess) * 60_000;
}

export function addDays(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay(); // 0 = dimanche
const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const toHm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

// ---------- Types d'événements ----------

export type Range = [string, string];
export type Weekly = Record<string, Range[]>; // "0" (dimanche) … "6" (samedi)
export type Meeting = "in_person" | "meet" | "link" | "phone";
export const MEETING_LABEL: Record<Meeting, string> = { in_person: "En personne", meet: "Google Meet", link: "Lien personnalisé", phone: "Appel téléphonique" };

export type EventType = {
  id: number;
  name: string;
  description: string;
  color: string;
  calendar: string;
  meeting: Meeting;
  location: string;
  duration: number;
  notice: number;
  horizon: number;
  bufferBefore: number;
  bufferAfter: number;
  capacity: number;
  weekly: Weekly;
  overrides: Record<string, Range[]>; // date → plages (liste vide = fermé ce jour-là)
  offerOnly: boolean;
  emailContact: boolean;
  reminders: boolean;
  publicPage: boolean;
  slug: string;
  active: boolean;
  createdAt: number;
};

export const DEFAULT_WEEKLY: Weekly = {
  "1": [["09:00", "17:00"]],
  "2": [["09:00", "17:00"]],
  "3": [["09:00", "17:00"]],
  "4": [["09:00", "17:00"]],
  "5": [["09:00", "17:00"]],
  "6": [],
  "0": [],
};

type TypeRow = Record<string, unknown>;
const toType = (r: TypeRow): EventType => ({
  id: r.id as number,
  name: r.name as string,
  description: r.description as string,
  color: r.color as string,
  calendar: r.calendar as string,
  meeting: r.meeting as Meeting,
  location: r.location as string,
  duration: r.duration as number,
  notice: r.notice as number,
  horizon: r.horizon as number,
  bufferBefore: r.buffer_before as number,
  bufferAfter: r.buffer_after as number,
  capacity: r.capacity as number,
  weekly: JSON.parse(r.weekly as string) as Weekly,
  overrides: JSON.parse(r.overrides as string) as Record<string, Range[]>,
  offerOnly: r.offer_only === 1,
  emailContact: r.email_contact === 1,
  reminders: r.reminders === 1,
  publicPage: r.public_page === 1,
  slug: r.slug as string,
  active: r.active === 1,
  createdAt: r.created_at as number,
});

export const listEventTypes = () => (db.prepare(`SELECT * FROM event_types ORDER BY created_at`).all() as TypeRow[]).map(toType);
export const activeEventTypes = () => listEventTypes().filter((t) => t.active);
export function getEventType(id: number) {
  const r = db.prepare(`SELECT * FROM event_types WHERE id = ?`).get(id) as TypeRow | undefined;
  return r ? toType(r) : null;
}
export function eventTypeBySlug(slug: string) {
  const r = db.prepare(`SELECT * FROM event_types WHERE slug = ?`).get(slug) as TypeRow | undefined;
  return r ? toType(r) : null;
}

const clampInt = (v: unknown, min: number, max: number, d: number) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Math.round(Number(v)))) : d);

function cleanRanges(v: unknown): Range[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((r): r is Range => Array.isArray(r) && HM.test(String(r[0])) && HM.test(String(r[1])) && toMin(r[0]) < toMin(r[1]))
    .map((r) => [r[0], r[1]] as Range)
    .sort((a, b) => toMin(a[0]) - toMin(b[0]))
    .slice(0, 6);
}

function slugify(s: string) {
  const base = s.toLowerCase().normalize("NFD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "rdv";
  return `${base}-${randomBytes(3).toString("hex")}`;
}

export type EventTypeInput = Partial<Omit<EventType, "id" | "slug" | "createdAt">>;

export function saveEventType(id: number | null, input: EventTypeInput): EventType {
  const cur = id ? getEventType(id) : null;
  if (id && !cur) throw new Error("Type d'événement introuvable");
  const name = (input.name ?? cur?.name ?? "").trim().slice(0, 80);
  if (!name) throw new Error("Donne un nom à l'événement.");
  const weeklyIn = input.weekly ?? cur?.weekly ?? DEFAULT_WEEKLY;
  const weekly: Weekly = Object.fromEntries(["0", "1", "2", "3", "4", "5", "6"].map((k) => [k, cleanRanges(weeklyIn[k])]));
  const ovIn = input.overrides ?? cur?.overrides ?? {};
  const overrides = Object.fromEntries(
    Object.entries(ovIn)
      .filter(([d]) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .slice(0, 100)
      .map(([d, r]) => [d, cleanRanges(r)]),
  );
  const meeting = (["in_person", "meet", "link", "phone"] as const).includes(input.meeting as Meeting) ? (input.meeting as Meeting) : (cur?.meeting ?? "in_person");
  const v = {
    name,
    description: (input.description ?? cur?.description ?? "").slice(0, 600),
    color: (input.color ?? cur?.color ?? "blue").slice(0, 20),
    calendar: (input.calendar ?? cur?.calendar ?? "").trim().slice(0, 60),
    meeting,
    location: (input.location ?? cur?.location ?? "").slice(0, 300),
    duration: clampInt(input.duration ?? cur?.duration, 5, 480, 30),
    notice: clampInt(input.notice ?? cur?.notice, 0, 60 * 24 * 14, 240),
    horizon: clampInt(input.horizon ?? cur?.horizon, 1, 365, 28),
    bufferBefore: clampInt(input.bufferBefore ?? cur?.bufferBefore, 0, 240, 0),
    bufferAfter: clampInt(input.bufferAfter ?? cur?.bufferAfter, 0, 240, 0),
    capacity: clampInt(input.capacity ?? cur?.capacity, 1, 100, 1),
    offerOnly: input.offerOnly ?? cur?.offerOnly ?? false,
    emailContact: input.emailContact ?? cur?.emailContact ?? true,
    reminders: input.reminders ?? cur?.reminders ?? true,
    publicPage: input.publicPage ?? cur?.publicPage ?? false,
    active: input.active ?? cur?.active ?? true,
  };
  const args = [
    v.name, v.description, v.color, v.calendar, v.meeting, v.location, v.duration, v.notice, v.horizon, v.bufferBefore, v.bufferAfter, v.capacity,
    JSON.stringify(weekly), JSON.stringify(overrides), v.offerOnly ? 1 : 0, v.emailContact ? 1 : 0, v.reminders ? 1 : 0, v.publicPage ? 1 : 0, v.active ? 1 : 0,
  ];
  if (cur) {
    db.prepare(
      `UPDATE event_types SET name = ?, description = ?, color = ?, calendar = ?, meeting = ?, location = ?, duration = ?, notice = ?, horizon = ?,
         buffer_before = ?, buffer_after = ?, capacity = ?, weekly = ?, overrides = ?, offer_only = ?, email_contact = ?, reminders = ?, public_page = ?, active = ?
       WHERE id = ?`,
    ).run(...args, cur.id);
    return getEventType(cur.id)!;
  }
  const res = db
    .prepare(
      `INSERT INTO event_types (name, description, color, calendar, meeting, location, duration, notice, horizon, buffer_before, buffer_after, capacity,
         weekly, overrides, offer_only, email_contact, reminders, public_page, active, slug, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(...args, slugify(v.name), Date.now());
  return getEventType(Number(res.lastInsertRowid))!;
}

export function deleteEventType(id: number) {
  const used = db.prepare(`SELECT COUNT(*) AS n FROM appointments WHERE type_id = ? AND status IN ('confirmed','pending') AND start_at > ?`).get(id, Date.now()) as { n: number };
  if (used.n) throw new Error(`${used.n} rendez-vous à venir utilisent ce type : annule-les ou désactive plutôt le type.`);
  db.prepare(`DELETE FROM event_types WHERE id = ?`).run(id);
}

// ---------- Créneaux libres ----------

export type Slot = { start: number; end: number; day: string; time: string };

/** Types qui partagent le même calendrier (même nom de calendrier, sinon le type seul). */
function calendarTypeIds(t: EventType): number[] {
  if (!t.calendar) return [t.id];
  return (db.prepare(`SELECT id FROM event_types WHERE calendar = ?`).all(t.calendar) as { id: number }[]).map((r) => r.id);
}

function busy(typeIds: number[], from: number, to: number, ignoreId?: number) {
  const ph = typeIds.map(() => "?").join(",");
  return db
    .prepare(`SELECT id, start_at, end_at FROM appointments WHERE type_id IN (${ph}) AND status IN ('confirmed','pending') AND end_at > ? AND start_at < ?`)
    .all(...typeIds, from, to)
    .filter((a) => (a as { id: number }).id !== ignoreId) as { id: number; start_at: number; end_at: number }[];
}

/** Créneaux libres d'un type entre deux jours (inclus). */
export function freeSlots(t: EventType, fromDay: string, toDay: string, opts: { ignoreId?: number; now?: number } = {}): Slot[] {
  const now = opts.now ?? Date.now();
  const earliest = now + t.notice * 60_000;
  const last = addDays(todayParis(), t.horizon);
  const end = toDay < last ? toDay : last;
  const step = Math.min(t.duration, 30);
  const ids = calendarTypeIds(t);
  const taken = busy(ids, parisTs(fromDay, "00:00") - 86_400_000, parisTs(end, "23:59") + 86_400_000, opts.ignoreId);
  const google = gcalBusy(); // occupations de Google Agenda (si connecté)
  const out: Slot[] = [];
  for (let day = fromDay; day <= end; day = addDays(day, 1)) {
    const ranges = t.overrides[day] ?? t.weekly[String(weekday(day))] ?? [];
    for (const [a, b] of ranges) {
      for (let m = toMin(a); m + t.duration <= toMin(b); m += step) {
        const start = parisTs(day, toHm(m));
        const stop = start + t.duration * 60_000;
        if (start < earliest) continue;
        const s0 = start - t.bufferBefore * 60_000;
        const s1 = stop + t.bufferAfter * 60_000;
        if (google.some(([g0, g1]) => g0 < s1 && g1 > s0)) continue;
        const overlapping = taken.filter((x) => x.start_at < s1 && x.end_at > s0).length;
        if (overlapping < t.capacity) out.push({ start, end: stop, day, time: toHm(m) });
      }
    }
    if (out.length > 400) break;
  }
  return out;
}

// ---------- Rendez-vous ----------

export type ApptStatus = "confirmed" | "pending" | "cancelled" | "no_show" | "done";
export type Appointment = {
  id: number;
  typeId: number;
  typeName: string;
  color: string;
  jid: string | null;
  name: string;
  phone: string | null;
  email: string | null;
  startAt: number;
  endAt: number;
  status: ApptStatus;
  source: "ia" | "manual" | "page";
  notes: string | null;
  meetUrl: string | null;
  inGoogle: boolean;
  createdAt: number;
};

const toAppt = (r: Record<string, unknown>): Appointment => ({
  id: r.id as number,
  typeId: r.type_id as number,
  typeName: (r.type_name as string | null) ?? "Type supprimé",
  color: (r.color as string | null) ?? "zinc",
  jid: (r.jid as string | null) ?? null,
  name: r.name as string,
  phone: (r.phone as string | null) ?? null,
  email: (r.email as string | null) ?? null,
  startAt: r.start_at as number,
  endAt: r.end_at as number,
  status: r.status as ApptStatus,
  source: r.source as Appointment["source"],
  notes: (r.notes as string | null) ?? null,
  meetUrl: (r.meet_url as string | null) ?? null,
  inGoogle: !!r.google_event_id,
  createdAt: r.created_at as number,
});

const SELECT = `SELECT a.*, t.name AS type_name, t.color FROM appointments a LEFT JOIN event_types t ON t.id = a.type_id`;

export function listAppointments(opts: { from?: number; to?: number } = {}): Appointment[] {
  return (db.prepare(`${SELECT} WHERE a.start_at >= ? AND a.start_at < ? ORDER BY a.start_at`).all(opts.from ?? 0, opts.to ?? 8.64e15) as Record<string, unknown>[]).map(toAppt);
}

export function getAppointment(id: number) {
  const r = db.prepare(`${SELECT} WHERE a.id = ?`).get(id) as Record<string, unknown> | undefined;
  return r ? toAppt(r) : null;
}

/** Rendez-vous à venir d'un contact (pour l'IA et la fiche contact). */
export function upcomingFor(jid: string): Appointment[] {
  return (db.prepare(`${SELECT} WHERE a.jid = ? AND a.status IN ('confirmed','pending') AND a.start_at > ? ORDER BY a.start_at`).all(jid, Date.now()) as Record<string, unknown>[]).map(toAppt);
}

export type BookInput = {
  typeId: number;
  startAt: number;
  jid?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
  source: Appointment["source"];
  force?: boolean; // réservation manuelle hors créneau (l'équipe décide)
};

export function bookAppointment(input: BookInput): Appointment {
  const t = getEventType(input.typeId);
  if (!t) throw new Error("Type d'événement introuvable");
  if (!t.active && input.source !== "manual") throw new Error("Ce type de rendez-vous n'est plus proposé.");
  const day = dayOf(input.startAt);
  if (!input.force) {
    const ok = freeSlots(t, day, day).some((s) => s.start === input.startAt);
    if (!ok) throw new Error("Ce créneau n'est plus disponible.");
  }
  const chat = input.jid ? getChat(input.jid) : null;
  const name = (input.name || chat?.customName || chat?.name || (chat?.phone ? `+${chat.phone}` : "") || "Contact").trim().slice(0, 100);
  const phone = (input.phone ?? chat?.phone ?? null)?.replace(/[^\d+]/g, "").slice(0, 20) || null;
  const email = (input.email ?? chat?.email ?? null)?.trim().slice(0, 200) || null;
  const status: ApptStatus = t.offerOnly && input.source !== "manual" ? "pending" : "confirmed";
  const now = Date.now();
  const res = db
    .prepare(
      `INSERT INTO appointments (type_id, jid, name, phone, email, start_at, end_at, status, source, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(t.id, input.jid ?? null, name, phone, email, input.startAt, input.startAt + t.duration * 60_000, status, input.source, input.notes?.slice(0, 1000) ?? null, now, now);
  const appt = getAppointment(Number(res.lastInsertRowid))!;
  // Google Agenda d'abord (lien Meet éventuel), puis les e-mails de confirmation.
  void import("./google-calendar")
    .then((g) => g.syncAppointment(appt.id))
    .catch(() => {})
    .then(() => import("./appointment-notify"))
    .then((m) => m.notifyBooked(getAppointment(appt.id) ?? appt))
    .catch(() => {});
  emitAuto("appt_booked", appt.jid, apptEvent(appt));
  return appt;
}

export function updateAppointment(id: number, patch: { status?: ApptStatus; startAt?: number; notes?: string | null; force?: boolean }): Appointment {
  const a = getAppointment(id);
  if (!a) throw new Error("Rendez-vous introuvable");
  if (patch.startAt !== undefined && patch.startAt !== a.startAt) {
    const t = getEventType(a.typeId);
    if (!t) throw new Error("Type d'événement introuvable");
    const day = dayOf(patch.startAt);
    if (!patch.force && !freeSlots(t, day, day, { ignoreId: id }).some((s) => s.start === patch.startAt)) throw new Error("Ce créneau n'est plus disponible.");
    db.prepare(`UPDATE appointments SET start_at = ?, end_at = ?, reminded_day = 0, reminded_hour = 0, updated_at = ? WHERE id = ?`).run(
      patch.startAt,
      patch.startAt + (a.endAt - a.startAt),
      Date.now(),
      id,
    );
  }
  if (patch.status && ["confirmed", "pending", "cancelled", "no_show", "done"].includes(patch.status)) {
    db.prepare(`UPDATE appointments SET status = ?, updated_at = ? WHERE id = ?`).run(patch.status, Date.now(), id);
  }
  if (patch.notes !== undefined) db.prepare(`UPDATE appointments SET notes = ?, updated_at = ? WHERE id = ?`).run(patch.notes?.slice(0, 1000) ?? null, Date.now(), id);
  const fresh = getAppointment(id)!;
  if (fresh.startAt !== a.startAt || fresh.status !== a.status) void import("./google-calendar").then((g) => g.syncAppointment(id)).catch(() => {});
  if (fresh.startAt !== a.startAt) emitAuto("appt_rescheduled", fresh.jid, { ...apptEvent(fresh), previousWhen: whenLabel(a.startAt) });
  if (fresh.status === "cancelled" && a.status !== "cancelled") emitAuto("appt_cancelled", fresh.jid, apptEvent(fresh));
  return fresh;
}

/** Données d'un rendez-vous pour les automatisations. */
function apptEvent(a: Appointment) {
  return { appointmentId: a.id, typeId: a.typeId, appointment: { when: whenLabel(a.startAt), type: a.typeName, name: a.name, phone: a.phone ?? "", email: a.email ?? "" } };
}

export function deleteAppointment(id: number) {
  const row = db.prepare(`SELECT google_event_id FROM appointments WHERE id = ?`).get(id) as { google_event_id: string | null } | undefined;
  db.prepare(`DELETE FROM appointments WHERE id = ?`).run(id);
  if (row?.google_event_id) void import("./google-calendar").then((g) => g.removeGoogleEvent(row.google_event_id)).catch(() => {});
}

/** Nombre de rendez-vous pris (créés) entre deux instants, hors annulés. */
export function bookingsCreated(from: number, to: number): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM appointments WHERE created_at >= ? AND created_at < ? AND status != 'cancelled'`).get(from, to) as { n: number }).n;
}

/** Libellé lisible : « mardi 2 décembre à 14:30 ». */
export function whenLabel(ts: number) {
  const d = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(ts);
  return `${d} à ${hmOf(ts).replace(":", " h ")}`.replace(/ h 00$/, " h");
}

// ---------- Contexte pour l'agent IA ----------

/** Bloc ajouté au prompt de l'agent : types proposés, prochains créneaux, rendez-vous du contact, et l'action RDV. */
export function bookingContext(jid: string | null): string {
  const types = activeEventTypes();
  if (!types.length) return "";
  const today = todayParis();
  const lines: string[] = [];
  for (const t of types) {
    const slots = freeSlots(t, today, addDays(today, 14));
    const byDay = new Map<string, string[]>();
    for (const s of slots) {
      if (!byDay.has(s.day) && byDay.size >= 4) break;
      const list = byDay.get(s.day) ?? [];
      if (list.length < 10) list.push(s.time);
      byDay.set(s.day, list);
    }
    const where = t.meeting === "in_person" ? `en personne${t.location ? `, ${t.location}` : ""}` : MEETING_LABEL[t.meeting].toLowerCase();
    lines.push(
      `• N°${t.id} « ${t.name} » — ${t.duration} min, ${where}${t.description ? `. ${t.description}` : ""}${t.offerOnly ? ". (Réservation confirmée ensuite par l'équipe : dis au contact que c'est en attente de confirmation.)" : ""}\n` +
        (byDay.size
          ? [...byDay].map(([d, times]) => `  ${new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })} (${d}) : ${times.join(", ")}`).join("\n")
          : "  Aucun créneau libre dans les 15 prochains jours."),
    );
  }
  const mine = jid ? upcomingFor(jid) : [];
  return [
    `Prise de rendez-vous (heure de Paris, aujourd'hui ${today}). Rendez-vous proposés et prochains créneaux libres :\n${lines.join("\n")}`,
    mine.length ? `Rendez-vous déjà pris par ce contact : ${mine.map((a) => `${a.typeName} le ${whenLabel(a.startAt)}${a.status === "pending" ? " (en attente de confirmation)" : ""}`).join(" ; ")}.` : "",
    "Pour réserver : propose 2 ou 3 créneaux de la liste ; quand le contact en a choisi un clairement, écris l'action [[RDV: numéro | AAAA-MM-JJ HH:MM]] (ex. [[RDV: 3 | 2026-12-02 14:30]]) et confirme-lui le jour et l'heure. " +
      "Ne propose ni ne confirme JAMAIS un créneau absent de la liste. Pour annuler ou déplacer un rendez-vous existant, utilise [[HUMAIN: …]].",
  ]
    .filter(Boolean)
    .join("\n");
}

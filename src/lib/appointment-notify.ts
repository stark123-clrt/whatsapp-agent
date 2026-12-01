import "server-only";

import { db, getChat } from "./db";
import { getEventType, MEETING_LABEL, whenLabel, type Appointment } from "./appointments";
import { aiPausedAll } from "./general-settings";
import { esc, sendEmail } from "./mailer";
import { listUsers } from "./users";

/**
 * Notifications des rendez-vous :
 * - à la réservation : e-mail de confirmation au contact (si le type le prévoit et qu'on a son e-mail),
 *   e-mail à l'équipe (membres qui reçoivent les alertes) ;
 * - rappels WhatsApp au contact la veille (24 h avant) et 1 h avant.
 */

function place(a: Appointment) {
  const t = getEventType(a.typeId);
  if (!t) return "";
  if (t.meeting === "in_person") return t.location ? `Lieu : ${t.location}` : "";
  if (t.meeting === "phone") return "Nous vous appellerons au numéro indiqué.";
  if (t.meeting === "meet" && a.meetUrl) return `Google Meet : ${a.meetUrl}`;
  return t.location ? `${MEETING_LABEL[t.meeting]} : ${t.location}` : MEETING_LABEL[t.meeting];
}

export async function notifyBooked(a: Appointment) {
  const t = getEventType(a.typeId);
  if (!t) return;
  const when = whenLabel(a.startAt);
  if (t.emailContact && a.email) {
    await sendEmail({
      to: a.email,
      subject: `${a.status === "pending" ? "Demande de rendez-vous reçue" : "Rendez-vous confirmé"} — ${t.name}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0f172a">
        <h2 style="font-size:20px">${a.status === "pending" ? "Votre demande est bien reçue" : "Votre rendez-vous est confirmé"}</h2>
        <p>Bonjour ${esc(a.name)},</p>
        <p><b>${esc(t.name)}</b> — ${esc(when)} (${t.duration} min).</p>
        ${place(a) ? `<p>${esc(place(a))}</p>` : ""}
        ${a.status === "pending" ? "<p>Nous vous confirmons le créneau très vite.</p>" : ""}
        <p style="color:#64748b;font-size:13px">Pour annuler ou déplacer, répondez simplement à notre conversation.</p>
      </div>`,
    });
  }
  const team = listUsers().filter((u) => u.alertEmail);
  for (const u of team) {
    await sendEmail({
      to: u.email,
      subject: `Nouveau rendez-vous : ${a.name} — ${when}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0f172a">
        <p style="color:#2A6CDC;font-weight:700;font-size:13px">Stark Marketing · Rendez-vous</p>
        <h2 style="font-size:19px;margin:6px 0">${esc(a.name)} — ${esc(t.name)}</h2>
        <p>${esc(when)} · ${t.duration} min${a.status === "pending" ? " · <b>à confirmer</b>" : ""}</p>
        <p style="color:#64748b">Réservé ${a.source === "ia" ? "par l'agent IA dans la conversation" : a.source === "page" ? "depuis la page de réservation" : "par l'équipe"}.${a.phone ? ` Téléphone : +${esc(a.phone.replace(/^\+/, ""))}.` : ""}${a.email ? ` E-mail : ${esc(a.email)}.` : ""}</p>
      </div>`,
    });
  }
}

// ---------- Rappels ----------

const g = globalThis as typeof globalThis & { __apptTimer?: NodeJS.Timeout; __apptBusy?: boolean };

export function startAppointmentScheduler() {
  if (g.__apptTimer) return;
  g.__apptTimer = setInterval(() => void tick(), 60_000);
}

async function tick() {
  if (g.__apptBusy || aiPausedAll()) return;
  g.__apptBusy = true;
  try {
    const { getSocket } = await import("./whatsapp");
    const sock = getSocket();
    if (!sock) return;
    const now = Date.now();
    const rows = db
      .prepare(
        `SELECT id, type_id, jid, name, start_at, created_at, reminded_day, reminded_hour, meet_url FROM appointments
          WHERE status = 'confirmed' AND jid IS NOT NULL AND start_at > ? AND start_at < ? AND (reminded_day = 0 OR reminded_hour = 0)`,
      )
      .all(now, now + 24 * 3_600_000) as { id: number; type_id: number; jid: string; name: string; start_at: number; created_at: number; reminded_day: number; reminded_hour: number; meet_url: string | null }[];
    for (const r of rows.slice(0, 5)) {
      const t = getEventType(r.type_id);
      const chat = getChat(r.jid);
      if (!t?.reminders || chat?.channel !== "whatsapp" || chat.spam) {
        db.prepare(`UPDATE appointments SET reminded_day = 1, reminded_hour = 1 WHERE id = ?`).run(r.id);
        continue;
      }
      const left = r.start_at - now;
      // Pas de rappel « veille » pour un rendez-vous pris il y a moins de 24 h : le rappel d'1 h suffit.
      const dayDue = !r.reminded_day && r.start_at - r.created_at > 24 * 3_600_000 && left > 3 * 3_600_000;
      const hourDue = !r.reminded_hour && left <= 65 * 60_000;
      if (!dayDue && !hourDue) continue;
      const first = r.name.split(" ")[0];
      const where = t.meeting === "in_person" && t.location ? ` (${t.location})` : r.meet_url ? ` (lien Google Meet : ${r.meet_url})` : "";
      const text = hourDue
        ? `Bonjour ${first}, petit rappel : votre rendez-vous « ${t.name} » commence dans 1 heure, à ${whenLabel(r.start_at).split(" à ")[1]}${where}. À tout à l'heure !`
        : `Bonjour ${first}, nous vous rappelons votre rendez-vous « ${t.name} » ${whenLabel(r.start_at)}${where}. Si vous avez un empêchement, répondez simplement à ce message.`;
      try {
        const { sendBroadcastMessage } = await import("./agent");
        await sendBroadcastMessage(sock, r.jid, text, null, "ai", null);
        db.prepare(`UPDATE appointments SET ${hourDue ? "reminded_hour = 1, reminded_day = 1" : "reminded_day = 1"} WHERE id = ?`).run(r.id);
        console.log(`[rendez-vous] rappel ${hourDue ? "1 h" : "veille"} envoyé (${r.name})`);
      } catch (err) {
        console.error(`[rendez-vous] rappel impossible : ${err instanceof Error ? err.message : err}`);
      }
    }
  } finally {
    g.__apptBusy = false;
  }
}

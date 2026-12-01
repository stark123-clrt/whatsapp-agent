import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { db } from "./db";

/**
 * Google Agenda (API officielle, OAuth) :
 * - chaque rendez-vous Stark est créé / déplacé / annulé dans l'agenda Google connecté (lien Google Meet si le type l'utilise) ;
 * - les événements « occupé » de l'agenda Google bloquent les créneaux proposés par l'IA et la page de réservation.
 * Les jetons sont chiffrés en base. Adresse de retour à déclarer dans Google Cloud : {appli}/api/google-calendar/callback
 */

db.exec(`CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);

const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar.freebusy"];
const API = "https://www.googleapis.com/calendar/v3";
const TZ = "Europe/Paris";

export const gcalAvailable = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

// ---------- Réglages et jetons (chiffrés) ----------

type Stored = {
  refresh: string; // chiffré
  access?: string; // chiffré
  expiresAt?: number;
  email: string;
  connectedAt: number;
  push: boolean; // créer les rendez-vous dans Google
  blockBusy: boolean; // les occupations Google bloquent les créneaux
  lastSync?: number;
  lastError?: string | null;
};

const KEY = "google_calendar";
const key = () => createHash("sha256").update(`${process.env.AUTH_SECRET || `${process.env.ADMIN_PASSWORD ?? ""}::agent-whatsapp`}::gcal`).digest();

function seal(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
}
function open(sealed: string) {
  const [iv, tag, data] = sealed.split(".").map((s) => Buffer.from(s, "base64url"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString("utf8");
}

function read(): Stored | null {
  const r = db.prepare(`SELECT value FROM app_settings WHERE key = ?`).get(KEY) as { value: string } | undefined;
  if (!r) return null;
  try {
    return JSON.parse(r.value) as Stored;
  } catch {
    return null;
  }
}
function write(s: Stored | null) {
  if (!s) db.prepare(`DELETE FROM app_settings WHERE key = ?`).run(KEY);
  else db.prepare(`INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(KEY, JSON.stringify(s));
}

export type GcalStatus = { available: boolean; connected: boolean; email: string | null; push: boolean; blockBusy: boolean; lastSync: number | null; lastError: string | null; busyCount: number };

export function gcalStatus(): GcalStatus {
  const s = read();
  return {
    available: gcalAvailable(),
    connected: !!s,
    email: s?.email ?? null,
    push: s?.push ?? true,
    blockBusy: s?.blockBusy ?? true,
    lastSync: s?.lastSync ?? null,
    lastError: s?.lastError ?? null,
    busyCount: cache.busy.length,
  };
}

export function saveGcalSettings(patch: { push?: boolean; blockBusy?: boolean }) {
  const s = read();
  if (!s) throw new Error("Google Agenda n'est pas connecté");
  write({ ...s, ...(typeof patch.push === "boolean" ? { push: patch.push } : {}), ...(typeof patch.blockBusy === "boolean" ? { blockBusy: patch.blockBusy } : {}) });
  if (patch.blockBusy === false) cache.busy = [];
  if (patch.blockBusy === true) void refreshBusy();
}

// ---------- Connexion OAuth ----------

export function gcalAuthUrl(redirectUri: string, state: string) {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!);
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", SCOPES.join(" "));
  u.searchParams.set("access_type", "offline"); // jeton de renouvellement : l'appli reste connectée
  u.searchParams.set("prompt", "consent select_account");
  u.searchParams.set("include_granted_scopes", "true");
  u.searchParams.set("state", state);
  return u.toString();
}

async function tokenRequest(params: Record<string, string>) {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...params }),
    signal: AbortSignal.timeout(15_000),
  });
  return (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string };
}

/** Retour de Google : échange le code, vérifie les autorisations accordées, enregistre la connexion. */
export async function gcalConnect(code: string, redirectUri: string) {
  const t = await tokenRequest({ code, redirect_uri: redirectUri, grant_type: "authorization_code" });
  if (!t.access_token) throw new Error(`Google a refusé la connexion${t.error_description ? ` : ${t.error_description}` : "."}`);
  if (!t.refresh_token) throw new Error("Google n'a pas fourni d'accès durable. Retire l'accès de Stark Marketing dans ton compte Google (Sécurité → Applications tierces) puis reconnecte.");
  if (!(t.scope ?? "").includes("calendar.events")) throw new Error("L'accès à l'agenda n'a pas été accordé : coche bien la case « Afficher et modifier les événements » lors de la connexion.");
  const info = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(15_000) });
  const p = (await info.json().catch(() => ({}))) as { email?: string };
  const prev = read();
  write({
    refresh: seal(t.refresh_token),
    access: seal(t.access_token),
    expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000 - 60_000,
    email: p.email ?? "compte Google",
    connectedAt: Date.now(),
    push: prev?.push ?? true,
    blockBusy: prev?.blockBusy ?? true,
    lastError: null,
  });
  await refreshBusy();
  void pushUpcoming();
}

/** Déconnexion : l'accès est révoqué chez Google et les jetons effacés (les rendez-vous restent). */
export async function gcalDisconnect() {
  const s = read();
  write(null);
  cache.busy = [];
  if (!s) return;
  try {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(open(s.refresh))}`, { method: "POST", signal: AbortSignal.timeout(10_000) });
  } catch {}
}

async function accessToken(): Promise<string> {
  const s = read();
  if (!s) throw new Error("Google Agenda n'est pas connecté");
  if (s.access && s.expiresAt && s.expiresAt > Date.now()) return open(s.access);
  const t = await tokenRequest({ refresh_token: open(s.refresh), grant_type: "refresh_token" });
  if (!t.access_token) {
    const msg = t.error === "invalid_grant" ? "L'accès à Google Agenda a expiré ou a été retiré : reconnecte-le dans Rendez-vous." : `Renouvellement impossible : ${t.error_description ?? t.error ?? "erreur inconnue"}`;
    write({ ...s, lastError: msg });
    throw new Error(msg);
  }
  write({ ...s, access: seal(t.access_token), expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000 - 60_000, lastError: null });
  return t.access_token;
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await accessToken();
  const r = await fetch(`${API}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) }, signal: AbortSignal.timeout(15_000) });
  if (r.status === 204) return {} as T;
  const d = (await r.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!r.ok) throw new Error(`Google Agenda (${r.status}) : ${d.error?.message ?? "erreur"}`);
  return d;
}

// ---------- Occupations Google → créneaux bloqués ----------

const g = globalThis as unknown as { __gcal?: { busy: [number, number][]; timer?: NodeJS.Timeout } };
const cache = (g.__gcal ??= { busy: [] });

/** Périodes occupées dans Google Agenda (lecture instantanée, mise à jour toutes les 5 minutes). */
export function gcalBusy(): [number, number][] {
  return cache.busy;
}

type GEvent = {
  id: string;
  status?: string;
  transparency?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
  extendedProperties?: { private?: Record<string, string> };
  hangoutLink?: string;
};

export async function refreshBusy() {
  const s = read();
  if (!s || !s.blockBusy) {
    cache.busy = [];
    return;
  }
  try {
    const now = Date.now();
    const { parisTs } = await import("./appointments");
    const busy: [number, number][] = [];
    let pageToken = "";
    for (let page = 0; page < 5; page++) {
      const q = new URLSearchParams({ timeMin: new Date(now - 86_400_000).toISOString(), timeMax: new Date(now + 120 * 86_400_000).toISOString(), singleEvents: "true", maxResults: "2500", ...(pageToken ? { pageToken } : {}) });
      const d = await api<{ items?: GEvent[]; nextPageToken?: string }>(`/calendars/primary/events?${q}`);
      for (const e of d.items ?? []) {
        if (e.status === "cancelled" || e.transparency === "transparent") continue; // « Disponible » : ne bloque pas
        if (e.extendedProperties?.private?.starkAppointment) continue; // nos propres rendez-vous (déjà comptés)
        if (e.attendees?.some((a) => a.self && a.responseStatus === "declined")) continue;
        if (e.start?.dateTime && e.end?.dateTime) busy.push([Date.parse(e.start.dateTime), Date.parse(e.end.dateTime)]);
        else if (e.start?.date && e.end?.date) busy.push([parisTs(e.start.date, "00:00"), parisTs(e.end.date, "00:00")]); // journée entière marquée « Occupé »
      }
      if (!d.nextPageToken) break;
      pageToken = d.nextPageToken;
    }
    cache.busy = busy;
    const cur = read();
    if (cur) write({ ...cur, lastSync: Date.now(), lastError: null });
  } catch (err) {
    const cur = read();
    if (cur) write({ ...cur, lastError: err instanceof Error ? err.message : String(err) });
  }
}

// ---------- Rendez-vous Stark → événements Google ----------

/** Crée, met à jour ou supprime l'événement Google d'un rendez-vous. Ne lève jamais d'erreur. */
export async function syncAppointment(id: number) {
  const s = read();
  if (!s || !s.push) return;
  try {
    const { getAppointment, getEventType, MEETING_LABEL } = await import("./appointments");
    const row = db.prepare(`SELECT google_event_id FROM appointments WHERE id = ?`).get(id) as { google_event_id: string | null } | undefined;
    const a = getAppointment(id);
    if (!a || !row) return;
    const eventId = row.google_event_id;
    if (a.status === "cancelled" || a.status === "no_show") {
      if (eventId && a.status === "cancelled") {
        await api(`/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=none`, { method: "DELETE" }).catch(() => {});
        db.prepare(`UPDATE appointments SET google_event_id = NULL WHERE id = ?`).run(id);
      }
      return;
    }
    const t = getEventType(a.typeId);
    const { appUrl } = await import("./auth");
    const description = [
      `Rendez-vous pris ${a.source === "ia" ? "par l'IA" : a.source === "page" ? "sur la page de réservation" : "par l'équipe"} dans Stark Marketing.`,
      a.phone ? `Téléphone : +${a.phone.replace(/^\+/, "")}` : "",
      a.email ? `E-mail : ${a.email}` : "",
      a.notes ? `Notes : ${a.notes}` : "",
      a.jid ? `Discussion : ${appUrl()}/?c=${encodeURIComponent(a.jid)}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    const body: Record<string, unknown> = {
      summary: `${a.status === "pending" ? "[À confirmer] " : ""}${a.typeName} · ${a.name}`,
      description,
      start: { dateTime: new Date(a.startAt).toISOString(), timeZone: TZ },
      end: { dateTime: new Date(a.endAt).toISOString(), timeZone: TZ },
      location: t?.meeting === "in_person" ? t.location : t && t.meeting !== "meet" ? MEETING_LABEL[t.meeting] + (t.location ? ` : ${t.location}` : "") : undefined,
      extendedProperties: { private: { starkAppointment: String(a.id) } },
      reminders: { useDefault: true },
    };
    const wantsMeet = t?.meeting === "meet";
    if (eventId) {
      const e = await api<GEvent>(`/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=none`, { method: "PATCH", body: JSON.stringify(body) }).catch(async (err) => {
        // Événement supprimé à la main dans Google : on le recrée.
        if (String(err).includes("(404)") || String(err).includes("(410)")) return null;
        throw err;
      });
      if (e) return;
      db.prepare(`UPDATE appointments SET google_event_id = NULL WHERE id = ?`).run(id);
    }
    if (wantsMeet) body.conferenceData = { createRequest: { requestId: `stark-${a.id}-${Date.now()}`, conferenceSolutionKey: { type: "hangoutsMeet" } } };
    const e = await api<GEvent>(`/calendars/primary/events?sendUpdates=none${wantsMeet ? "&conferenceDataVersion=1" : ""}`, { method: "POST", body: JSON.stringify(body) });
    db.prepare(`UPDATE appointments SET google_event_id = ?, meet_url = COALESCE(?, meet_url) WHERE id = ?`).run(e.id, e.hangoutLink ?? null, id);
  } catch (err) {
    const cur = read();
    if (cur) write({ ...cur, lastError: err instanceof Error ? err.message : String(err) });
  }
}

/** Supprime l'événement Google d'un rendez-vous effacé. */
export async function removeGoogleEvent(eventId: string | null) {
  if (!eventId || !read()) return;
  await api(`/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=none`, { method: "DELETE" }).catch(() => {});
}

/** À la connexion : envoie dans Google les rendez-vous à venir qui n'y sont pas encore. */
export async function pushUpcoming() {
  const s = read();
  if (!s?.push) return 0;
  const rows = db.prepare(`SELECT id FROM appointments WHERE google_event_id IS NULL AND status IN ('confirmed','pending') AND start_at > ? ORDER BY start_at LIMIT 200`).all(Date.now()) as { id: number }[];
  for (const r of rows) await syncAppointment(r.id);
  return rows.length;
}

export function startGoogleCalendarSync() {
  if (cache.timer) return;
  void refreshBusy();
  cache.timer = setInterval(() => void refreshBusy(), 5 * 60_000);
}

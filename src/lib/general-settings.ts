import "server-only";

import { db } from "./db";

/**
 * Réglages généraux de l'espace de travail (Paramètres → Général) :
 * - pause de toute l'IA (interrupteur d'urgence) ;
 * - réponses rapides affichées au-dessus de la zone de message ;
 * - heures calmes : aucune relance automatique la nuit (heure de Paris) ;
 * - archivage automatique des conversations restées sans réponse du contact.
 */

db.exec(`
  CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS quick_replies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    label TEXT NOT NULL,
    text TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0
  );
`);

export type GeneralSettings = {
  aiPausedAll: boolean;
  quickRepliesShown: boolean;
  quietHours: { enabled: boolean; start: number; end: number };
  autoArchiveDays: number; // 0 = désactivé
};

export const ARCHIVE_CHOICES = [0, 3, 7, 14, 30, 60, 90];

const DEFAULTS: GeneralSettings = {
  aiPausedAll: false,
  quickRepliesShown: true,
  quietHours: { enabled: true, start: 20, end: 8 },
  autoArchiveDays: 0,
};

const hour = (v: unknown, d: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 23 ? (v as number) : d);

export function getGeneral(): GeneralSettings {
  const row = db.prepare(`SELECT value FROM app_settings WHERE key = 'general'`).get() as { value: string } | undefined;
  let raw: Partial<GeneralSettings> = {};
  try {
    raw = row ? (JSON.parse(row.value) as Partial<GeneralSettings>) : {};
  } catch {
    /* valeurs par défaut */
  }
  return {
    aiPausedAll: raw.aiPausedAll === true,
    quickRepliesShown: raw.quickRepliesShown !== false,
    quietHours: {
      enabled: raw.quietHours?.enabled !== false,
      start: hour(raw.quietHours?.start, DEFAULTS.quietHours.start),
      end: hour(raw.quietHours?.end, DEFAULTS.quietHours.end),
    },
    autoArchiveDays: ARCHIVE_CHOICES.includes(raw.autoArchiveDays as number) ? (raw.autoArchiveDays as number) : 0,
  };
}

export function saveGeneral(patch: Partial<GeneralSettings>): GeneralSettings {
  const cur = getGeneral();
  const next: GeneralSettings = {
    aiPausedAll: typeof patch.aiPausedAll === "boolean" ? patch.aiPausedAll : cur.aiPausedAll,
    quickRepliesShown: typeof patch.quickRepliesShown === "boolean" ? patch.quickRepliesShown : cur.quickRepliesShown,
    quietHours: patch.quietHours
      ? {
          enabled: patch.quietHours.enabled !== false,
          start: hour(patch.quietHours.start, cur.quietHours.start),
          end: hour(patch.quietHours.end, cur.quietHours.end),
        }
      : cur.quietHours,
    autoArchiveDays: ARCHIVE_CHOICES.includes(patch.autoArchiveDays as number) ? (patch.autoArchiveDays as number) : cur.autoArchiveDays,
  };
  db.prepare(`INSERT INTO app_settings (key, value) VALUES ('general', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(JSON.stringify(next));
  return next;
}

export const aiPausedAll = () => getGeneral().aiPausedAll;

/** Heure actuelle à Paris (0-23). */
function parisHour(now = new Date()) {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Paris" }).format(now));
}

/** Sommes-nous dans les heures calmes (pas de relance) ? Gère les plages qui passent minuit (20 h → 8 h). */
export function inQuietHours(now = new Date()): boolean {
  const q = getGeneral().quietHours;
  if (!q.enabled || q.start === q.end) return false;
  const h = parisHour(now);
  return q.start < q.end ? h >= q.start && h < q.end : h >= q.start || h < q.end;
}

// ---------- Réponses rapides ----------

export type QuickReply = { id: number; label: string; text: string };

export function listQuickReplies(): QuickReply[] {
  return db.prepare(`SELECT id, label, text FROM quick_replies ORDER BY position, id`).all() as QuickReply[];
}

/** Remplace toute la liste (ordre compris). */
export function saveQuickReplies(items: { label?: string; text?: string }[]): QuickReply[] {
  const clean = items
    .map((i) => ({ label: (i.label ?? "").trim().slice(0, 40), text: (i.text ?? "").trim().slice(0, 2000) }))
    .filter((i) => i.text)
    .map((i) => ({ label: i.label || i.text.slice(0, 24), text: i.text }))
    .slice(0, 30);
  db.exec("BEGIN");
  try {
    db.prepare(`DELETE FROM quick_replies`).run();
    const ins = db.prepare(`INSERT INTO quick_replies (label, text, position) VALUES (?, ?, ?)`);
    clean.forEach((i, n) => ins.run(i.label, i.text, n));
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return listQuickReplies();
}

// ---------- Archivage automatique ----------

/**
 * Archive les discussions où ton dernier message (ou celui de l'IA) est resté sans réponse pendant N jours.
 * Un nouveau message du contact les ressort des archives (voir saveMessage).
 */
export function autoArchive(): number {
  const days = getGeneral().autoArchiveDays;
  if (!days) return 0;
  const limit = Date.now() - days * 86_400_000;
  const res = db
    .prepare(
      `UPDATE chats SET archived = 1
        WHERE archived = 0 AND spam = 0 AND last_at < ?
          AND (SELECT sender FROM messages m WHERE m.jid = chats.jid ORDER BY ts DESC LIMIT 1) IN ('ai', 'human')`,
    )
    .run(limit);
  return Number(res.changes);
}

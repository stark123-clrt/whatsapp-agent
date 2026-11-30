import "server-only";

import { generateReply } from "./ai";
import { db } from "./db";
import { logError } from "./error-log";
import { aiPausedAll } from "./general-settings";
import { bookingsCreated } from "./appointments";
import { esc, sendEmail } from "./mailer";
import { createTask, typeByName } from "./tasks";
import { listUsers } from "./users";

/**
 * Résumés quotidiens : chaque soir, l'IA lit les conversations du jour et rédige un récapitulatif
 * en sections (succès et échecs, actions à faire, alertes, ressenti des clients, ventes), avec les
 * chiffres de la journée. Les actions à faire peuvent devenir des cartes du tableau des tâches,
 * et le résumé peut être envoyé par e-mail à l'équipe.
 */

db.exec(`
  CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS daily_summaries (
    day TEXT PRIMARY KEY,
    stats TEXT NOT NULL,
    content TEXT,
    status TEXT NOT NULL,
    error TEXT,
    tasks_created INTEGER NOT NULL DEFAULT 0,
    emailed INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
`);

// ---------- Réglages ----------

export type SummarySection = { id: string; title: string; instruction: string; enabled: boolean };
export type SummaryConfig = {
  enabled: boolean;
  createTasks: boolean;
  hour: number; // heure de Paris à laquelle le résumé du jour est rédigé
  email: boolean; // envoi par e-mail aux membres qui reçoivent les alertes par e-mail
  sections: SummarySection[];
};

const DEFAULT_SECTIONS: SummarySection[] = [
  { id: "wins", title: "Succès, échecs et améliorations", instruction: "", enabled: true },
  { id: "tasks", title: "Tâches et actions", instruction: "", enabled: true },
  { id: "alerts", title: "Alertes et revues humaines", instruction: "", enabled: true },
  { id: "sentiment", title: "Analyse de sentiment", instruction: "", enabled: true },
  { id: "sales", title: "Réunions et ventes", instruction: "", enabled: true },
];

const SECTION_GOAL: Record<string, string> = {
  wins: "ce qui a bien marché (ventes, clients satisfaits, bonnes réponses de l'IA), ce qui a raté (questions sans réponse, clients perdus, erreurs de l'IA) et les améliorations concrètes à faire (FAQ à compléter, instructions à corriger)",
  tasks: "les actions concrètes que l'équipe doit faire suite aux conversations (rappeler, envoyer un devis, vérifier une commande…)",
  alerts: "les conversations où un humain doit intervenir ou relire : client mécontent, demande d'un humain, promesse que l'IA ne peut pas tenir, sujet sensible",
  sentiment: "l'humeur générale des clients (positive, neutre, négative) avec les raisons principales et les clients les plus contents ou mécontents",
  sales: "les rendez-vous pris, les ventes conclues, les devis demandés et les opportunités chaudes",
};

export function getSummaryConfig(): SummaryConfig {
  const row = db.prepare(`SELECT value FROM app_settings WHERE key = 'summaries'`).get() as { value: string } | undefined;
  let raw: Partial<SummaryConfig> = {};
  try {
    raw = row ? (JSON.parse(row.value) as Partial<SummaryConfig>) : {};
  } catch {
    /* défauts */
  }
  const known = new Map((raw.sections ?? []).map((s) => [s.id, s]));
  // Ordre enregistré, puis les sections par défaut qui manqueraient.
  const sections = [
    ...(raw.sections ?? []).filter((s) => DEFAULT_SECTIONS.some((d) => d.id === s.id)),
    ...DEFAULT_SECTIONS.filter((d) => !known.has(d.id)),
  ].map((s) => ({
    id: s.id,
    title: (s.title || DEFAULT_SECTIONS.find((d) => d.id === s.id)!.title).slice(0, 60),
    instruction: (s.instruction ?? "").slice(0, 400),
    enabled: s.enabled !== false,
  }));
  return {
    enabled: raw.enabled !== false,
    createTasks: raw.createTasks !== false,
    hour: Number.isInteger(raw.hour) && raw.hour! >= 0 && raw.hour! <= 23 ? raw.hour! : 21,
    email: raw.email === true,
    sections,
  };
}

export function saveSummaryConfig(patch: Partial<SummaryConfig>): SummaryConfig {
  const cur = getSummaryConfig();
  const next = { ...cur, ...patch, sections: patch.sections ?? cur.sections };
  db.prepare(`INSERT INTO app_settings (key, value) VALUES ('summaries', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(JSON.stringify(next));
  return getSummaryConfig();
}

// ---------- Dates (heure de Paris) ----------

const TZ = "Europe/Paris";

export function parisDay(ts = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(ts);
}

function parisHour(ts = Date.now()) {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: TZ }).format(ts));
}

/** Début et fin (ms) d'une journée de Paris « AAAA-MM-JJ ». */
export function dayRange(day: string): [number, number] {
  const [y, m, d] = day.split("-").map(Number);
  const startOf = (yy: number, mm: number, dd: number) => {
    const noon = Date.UTC(yy, mm - 1, dd, 12);
    const offset = parisHour(noon) - 12; // +1 l'hiver, +2 l'été
    return Date.UTC(yy, mm - 1, dd) - offset * 3_600_000;
  };
  return [startOf(y, m, d), startOf(y, m, d + 1)];
}

export const validDay = (s: string | null): s is string => Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)));

export function shiftDay(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// ---------- Chiffres du jour ----------

export type DayStats = {
  conversations: number;
  sent: number;
  received: number;
  aiReplies: number;
  alerts: number;
  bookings: number;
  newContacts: number;
  sales: number;
};

export function dayStats(day: string): DayStats {
  const [from, to] = dayRange(day);
  const m = db
    .prepare(
      `SELECT COUNT(DISTINCT jid) AS conv, SUM(sender IN ('ai','human')) AS sent, SUM(sender = 'contact') AS rec, SUM(sender = 'ai') AS ai
         FROM messages WHERE ts >= ? AND ts < ?`,
    )
    .get(from, to) as { conv: number; sent: number | null; rec: number | null; ai: number | null };
  const alertType = typeByName("Alerte humaine")?.id ?? -1;
  const alerts = db.prepare(`SELECT COUNT(*) AS n FROM tasks WHERE created_at >= ? AND created_at < ? AND (source = 'ia' OR type_id = ?)`).get(from, to, alertType) as { n: number };
  const contacts = db.prepare(`SELECT COUNT(*) AS n FROM chats WHERE created_at >= ? AND created_at < ?`).get(from, to) as { n: number };
  let sales = 0;
  try {
    sales = (db.prepare(`SELECT COALESCE(SUM(value), 0) AS v FROM deals WHERE won_at >= ? AND won_at < ?`).get(from, to) as { v: number }).v;
  } catch {
    /* pas encore d'opportunités */
  }
  return {
    conversations: m.conv,
    sent: m.sent ?? 0,
    received: m.rec ?? 0,
    aiReplies: m.ai ?? 0,
    alerts: alerts.n,
    bookings: bookingsCreated(from, to),
    newContacts: contacts.n,
    sales,
  };
}

// ---------- Rédaction ----------

export type SummaryAction = { title: string; detail: string; contact: string | null; jid: string | null; taskId: number | null };
export type SummaryContent = { headline: string; sections: Record<string, string[]>; actions: SummaryAction[] };
export type DailySummary = {
  day: string;
  stats: DayStats;
  status: "ready" | "empty" | "error" | "none";
  error: string | null;
  content: SummaryContent | null;
  createdAt: number | null;
};

type ChatRow = { jid: string; name: string | null; custom_name: string | null; phone: string | null; channel: string | null };
const SENDER: Record<string, string> = { contact: "Client", ai: "IA", human: "Équipe" };
const CHANNEL: Record<string, string> = { whatsapp: "WhatsApp", instagram: "Instagram", web: "site web" };

/** Conversations du jour, mises en forme pour l'IA (avec une limite de taille). */
function transcripts(day: string) {
  const [from, to] = dayRange(day);
  const chats = db
    .prepare(
      `SELECT c.jid, c.name, c.custom_name, c.phone, c.channel, COUNT(*) AS n
         FROM messages m JOIN chats c ON c.jid = m.jid
        WHERE m.ts >= ? AND m.ts < ? AND COALESCE(c.spam, 0) = 0
        GROUP BY c.jid ORDER BY n DESC LIMIT 40`,
    )
    .all(from, to) as (ChatRow & { n: number })[];
  const names = new Map<string, string>();
  const blocks: string[] = [];
  let budget = 24_000;
  for (const c of chats) {
    const who = c.custom_name ?? c.name ?? (c.phone ? `+${c.phone}` : "Visiteur");
    names.set(who.toLowerCase(), c.jid);
    const msgs = db
      .prepare(`SELECT sender, type, text FROM messages WHERE jid = ? AND ts >= ? AND ts < ? ORDER BY ts DESC LIMIT 30`)
      .all(c.jid, from, to)
      .reverse() as { sender: string; type: string; text: string | null }[];
    const lines = msgs.map((m) => `${SENDER[m.sender] ?? m.sender} : ${(m.text ?? `[${m.type}]`).replace(/\s+/g, " ").slice(0, 220)}`);
    const block = `### ${who} (${CHANNEL[c.channel ?? "whatsapp"] ?? c.channel})\n${lines.join("\n")}`;
    if (block.length > budget) break;
    budget -= block.length;
    blocks.push(block);
  }
  return { text: blocks.join("\n\n"), names, count: chats.length };
}

function parseJson<T>(raw: string): T {
  return JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as T;
}

export function getSummary(day: string): DailySummary {
  const row = db.prepare(`SELECT * FROM daily_summaries WHERE day = ?`).get(day) as
    | { stats: string; content: string | null; status: DailySummary["status"]; error: string | null; created_at: number }
    | undefined;
  const live = dayStats(day);
  if (!row) return { day, stats: live, status: "none", error: null, content: null, createdAt: null };
  return {
    day,
    // Chiffres toujours à jour (une vente gagnée plus tard compte quand même).
    stats: live,
    status: row.status,
    error: row.error,
    content: row.content ? (JSON.parse(row.content) as SummaryContent) : null,
    createdAt: row.created_at,
  };
}

/** Jours qui ont déjà un résumé (pour le calendrier). */
export function summaryDays(limit = 120): string[] {
  return (db.prepare(`SELECT day FROM daily_summaries WHERE status = 'ready' ORDER BY day DESC LIMIT ?`).all(limit) as { day: string }[]).map((r) => r.day);
}

const g = globalThis as typeof globalThis & { __summaryBusy?: Set<string> };

/** Rédige (ou réécrit) le résumé d'une journée. */
export async function generateSummary(day: string): Promise<DailySummary> {
  g.__summaryBusy ??= new Set();
  if (g.__summaryBusy.has(day)) throw new Error("Le résumé de ce jour est déjà en cours de rédaction.");
  g.__summaryBusy.add(day);
  try {
    const cfg = getSummaryConfig();
    const stats = dayStats(day);
    const save = (status: string, content: SummaryContent | null, error: string | null) =>
      db
        .prepare(
          `INSERT INTO daily_summaries (day, stats, content, status, error, created_at) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(day) DO UPDATE SET stats = excluded.stats, content = excluded.content, status = excluded.status, error = excluded.error, created_at = excluded.created_at`,
        )
        .run(day, JSON.stringify(stats), content ? JSON.stringify(content) : null, status, error, Date.now());

    const t = transcripts(day);
    if (!t.count) {
      save("empty", null, null);
      return getSummary(day);
    }
    const sections = cfg.sections.filter((s) => s.enabled);
    const spec = sections
      .map((s) => `- "${s.id}" (« ${s.title} ») : ${SECTION_GOAL[s.id] ?? ""}${s.instruction ? `. Consigne du responsable : ${s.instruction}` : ""}`)
      .join("\n");
    const ask = () => generateReply(
      [
        {
          role: "system",
          content:
            "Tu es l'assistant d'une petite entreprise. Tu rédiges le résumé de la journée de sa boîte de réception (WhatsApp, Instagram, site web), pour le gérant. " +
            "Écris en français, de façon directe et concrète, en citant les clients par leur nom. N'invente rien : appuie-toi uniquement sur les conversations fournies. " +
            "Chaque point fait une ou deux phrases. Une section sans rien d'utile reste une liste vide.\n\n" +
            `Sections à remplir :\n${spec}\n\n` +
            'Réponds UNIQUEMENT en JSON : {"headline": "la journée en une phrase", "sections": {"<id>": ["point", ...]}, ' +
            '"actions": [{"title": "action à faire, 8 mots max", "detail": "pourquoi et pour qui, une phrase", "contact": "nom du client tel qu\'écrit après ### ou null"}]}. ' +
            "Les actions sont seulement celles qu'un humain doit faire (5 au maximum).",
        },
        { role: "user", content: `Journée du ${day} — chiffres : ${stats.received} messages reçus, ${stats.sent} envoyés (dont ${stats.aiReplies} par l'IA), ${stats.newContacts} nouveaux contacts.\n\n${t.text}` },
      ],
      { temperature: 0.2, maxTokens: 3500 },
    );
    type Parsed = { headline?: string; sections?: Record<string, unknown>; actions?: { title?: string; detail?: string; contact?: string | null }[] };
    let parsed: Parsed | null = null;
    // Deux essais : le modèle renvoie parfois un JSON coupé ou mal formé.
    for (let attempt = 0; attempt < 2 && !parsed; attempt++) {
      const raw = await ask();
      try {
        parsed = parseJson<Parsed>(raw);
      } catch {
        console.error(`[résumés] réponse illisible (${raw.length} car.), essai ${attempt + 1}`);
      }
    }
    if (!parsed) throw new Error("L'IA a renvoyé un résumé illisible. Réessaie.");
    const content: SummaryContent = {
      headline: String(parsed.headline ?? "").slice(0, 300),
      sections: Object.fromEntries(
        sections.map((s) => {
          const v = parsed.sections?.[s.id];
          return [s.id, Array.isArray(v) ? v.map((x) => String(x).slice(0, 600)).filter(Boolean).slice(0, 8) : []];
        }),
      ),
      actions: (parsed.actions ?? [])
        .filter((a) => a?.title)
        .slice(0, 5)
        .map((a) => {
          const contact = a.contact && a.contact !== "null" ? String(a.contact).replace(/^#+\s*/, "").slice(0, 80) : null;
          return { title: String(a.title).slice(0, 120), detail: String(a.detail ?? "").slice(0, 400), contact, jid: contact ? (t.names.get(contact.toLowerCase()) ?? null) : null, taskId: null };
        }),
    };

    // Actions → cartes du tableau des tâches (une seule fois par journée, même si on régénère).
    const already = (db.prepare(`SELECT tasks_created FROM daily_summaries WHERE day = ?`).get(day) as { tasks_created: number } | undefined)?.tasks_created === 1;
    if (cfg.createTasks && !already && content.actions.length) {
      const typeId = typeByName("À faire")?.id ?? null;
      for (const a of content.actions) {
        const task = createTask(
          { title: a.title, description: `${a.detail}\n\nAction tirée du résumé du ${day}.`, typeId, priority: "medium", jid: a.jid },
          { source: "ia" },
        );
        a.taskId = task.id;
      }
    }
    save("ready", content, null);
    if (cfg.createTasks && content.actions.length) db.prepare(`UPDATE daily_summaries SET tasks_created = 1 WHERE day = ?`).run(day);
    return getSummary(day);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    db.prepare(
      `INSERT INTO daily_summaries (day, stats, status, error, created_at) VALUES (?, ?, 'error', ?, ?)
       ON CONFLICT(day) DO UPDATE SET status = 'error', error = excluded.error`,
    ).run(day, JSON.stringify(dayStats(day)), msg.slice(0, 300), Date.now());
    throw err;
  } finally {
    g.__summaryBusy.delete(day);
  }
}

// ---------- Tendances sur plusieurs jours ----------

export type Trend = { title: string; detail: string; days: number };

export async function analyzeTrends(days: 7 | 30 | 90): Promise<{ trends: Trend[]; analyzed: number }> {
  const from = shiftDay(parisDay(), -days);
  const rows = db
    .prepare(`SELECT day, content FROM daily_summaries WHERE status = 'ready' AND day > ? ORDER BY day`)
    .all(from) as { day: string; content: string }[];
  if (rows.length < 2) throw new Error("Il faut au moins deux jours avec un résumé pour dégager une tendance.");
  const text = rows
    .map((r) => {
      const c = JSON.parse(r.content) as SummaryContent;
      return `## ${r.day}\n${c.headline}\n${Object.values(c.sections).flat().map((p) => `- ${p}`).join("\n")}`;
    })
    .join("\n\n")
    .slice(0, 28_000);
  const raw = await generateReply(
    [
      {
        role: "system",
        content:
          "Tu analyses les résumés quotidiens d'une petite entreprise. Ne retiens que les tendances qui apparaissent sur DEUX JOURS OU PLUS " +
          "(questions qui reviennent, problèmes répétés, produits demandés, horaires chargés, erreurs de l'IA récurrentes). Une seule journée chargée n'est pas une tendance. " +
          'Réponds UNIQUEMENT en JSON : {"trends": [{"title": "tendance, 8 mots max", "detail": "ce qu\'on observe et ce qu\'il faudrait faire, deux phrases", "days": nombre de jours concernés}]} (8 au maximum, en français).',
      },
      { role: "user", content: text },
    ],
    { temperature: 0.2, maxTokens: 1800 },
  );
  const parsed = parseJson<{ trends?: Trend[] }>(raw);
  const trends = (parsed.trends ?? [])
    .filter((t) => t?.title && Number(t.days) >= 2)
    .slice(0, 8)
    .map((t) => ({ title: String(t.title).slice(0, 120), detail: String(t.detail ?? "").slice(0, 500), days: Number(t.days) }));
  return { trends, analyzed: rows.length };
}

// ---------- E-mail ----------

function summaryEmail(s: DailySummary, cfg: SummaryConfig, base: string) {
  const c = s.content!;
  const st = s.stats;
  const tile = (n: string | number, label: string) =>
    `<td style="padding:10px 12px;background:#f4f7fd;border-radius:10px;text-align:center"><div style="font-size:20px;font-weight:700;color:#1e3a8a">${n}</div><div style="font-size:12px;color:#64748b">${label}</div></td>`;
  const sections = cfg.sections
    .filter((x) => x.enabled && c.sections[x.id]?.length)
    .map((x) => `<h3 style="margin:22px 0 6px;font-size:15px;color:#0f172a">${esc(x.title)}</h3><ul style="margin:0;padding-left:18px;color:#334155;font-size:14px;line-height:1.55">${c.sections[x.id].map((p) => `<li>${esc(p)}</li>`).join("")}</ul>`)
    .join("");
  return `<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#0f172a">
    <p style="font-size:13px;color:#2A6CDC;font-weight:700;margin:0">Stark Marketing · Résumé du ${esc(new Date(`${s.day}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }))}</p>
    <h2 style="margin:6px 0 16px;font-size:20px">${esc(c.headline)}</h2>
    <table style="border-spacing:6px;margin:0 -6px"><tr>${tile(st.conversations, "Conversations")}${tile(st.received, "Reçus")}${tile(st.sent, "Envoyés")}${tile(st.newContacts, "Nouveaux contacts")}${tile(st.alerts, "Alertes")}</tr></table>
    ${sections}
    <p style="margin-top:26px"><a href="${base}/resumes?day=${s.day}" style="background:#2A6CDC;color:#fff;text-decoration:none;padding:10px 16px;border-radius:10px;font-weight:700;font-size:14px">Ouvrir le résumé</a></p>
  </div>`;
}

async function emailSummary(day: string) {
  const cfg = getSummaryConfig();
  const s = getSummary(day);
  if (!cfg.email || s.status !== "ready" || !s.content) return;
  const row = db.prepare(`SELECT value FROM app_settings WHERE key = 'app_origin'`).get() as { value: string } | undefined;
  const base = row ? (JSON.parse(row.value) as string) : (process.env.APP_URL ?? "");
  const html = summaryEmail(s, cfg, base);
  for (const u of listUsers().filter((x) => x.alertEmail)) {
    await sendEmail({ to: u.email, subject: `Résumé du jour — ${s.content.headline.slice(0, 80)}`, html });
  }
  db.prepare(`UPDATE daily_summaries SET emailed = 1 WHERE day = ?`).run(day);
}

// ---------- Planification ----------

const gs = globalThis as typeof globalThis & { __summaryTimer?: NodeJS.Timeout };

/** Toutes les 10 minutes : à partir de l'heure choisie, rédige le résumé du jour s'il n'existe pas (et rattrape la veille). */
export function startSummaryScheduler() {
  if (gs.__summaryTimer) return;
  gs.__summaryTimer = setInterval(() => void summaryTick(), 10 * 60_000);
  setTimeout(() => void summaryTick(), 60_000);
}

async function summaryTick() {
  try {
    const cfg = getSummaryConfig();
    if (!cfg.enabled || aiPausedAll()) return;
    const today = parisDay();
    const yesterday = shiftDay(today, -1);
    const has = (day: string) => Boolean(db.prepare(`SELECT 1 FROM daily_summaries WHERE day = ? AND status IN ('ready', 'empty')`).get(day));
    const todo = [...(!has(yesterday) ? [yesterday] : []), ...(parisHour() >= cfg.hour && !has(today) ? [today] : [])];
    for (const day of todo) {
      const failed = db.prepare(`SELECT 1 FROM daily_summaries WHERE day = ? AND status = 'error' AND created_at > ?`).get(day, Date.now() - 3_600_000);
      if (failed) continue; // on réessaie au plus une fois par heure
      try {
        const s = await generateSummary(day);
        console.log(`[résumés] ${day} : ${s.status}`);
        if (s.status === "ready") await emailSummary(day);
      } catch (err) {
        logError("APP-3005", { detail: `Résumé du ${day} : ${err instanceof Error ? err.message : err}` });
      }
    }
  } catch {
    /* rien */
  }
}

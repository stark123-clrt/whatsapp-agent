import "server-only";

import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { ChatMessage } from "./ai";
import type { Agent } from "./kb";
import { db, getChat } from "./db";
import { logError } from "./error-log";
import { appUrl } from "./auth";

/**
 * Fonctions personnalisées : des appels HTTP vers les outils de l'entreprise (boutique, CRM, réservation…)
 * que l'IA peut faire PENDANT une discussion. L'IA écrit [[FONCTION: nom {…}]], l'appli fait la requête,
 * redonne la réponse à l'IA, qui rédige alors sa vraie réponse au client.
 * Les fonctions appartiennent à l'espace ; chaque agent choisit celles qu'il peut utiliser (Capacités de l'IA).
 */

db.exec(`
  CREATE TABLE IF NOT EXISTS custom_functions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    def TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS custom_function_calls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    function_id INTEGER NOT NULL,
    jid TEXT,
    agent_id INTEGER,
    args_hash TEXT NOT NULL,
    args TEXT,
    ok INTEGER NOT NULL,
    status INTEGER,
    ms INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    result TEXT,
    test INTEGER NOT NULL DEFAULT 0,
    ts INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS fn_calls_by_fn ON custom_function_calls(function_id, ts);
  CREATE TABLE IF NOT EXISTS custom_function_jobs (
    token TEXT PRIMARY KEY,
    function_id INTEGER,
    function_name TEXT NOT NULL,
    jid TEXT,
    agent_id INTEGER,
    test INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    result TEXT,
    error TEXT,
    created_at INTEGER NOT NULL,
    done_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export const PARAM_TYPES = ["string", "number", "boolean", "array", "query_param"] as const;
export type Method = (typeof METHODS)[number];
export type ParamType = (typeof PARAM_TYPES)[number];

export type FnParam = { name: string; type: ParamType; required: boolean; description: string; bodyPath: string };
export type FnHeader = { key: string; value: string };
export type FnMapping = { from: string; to: string };

/** Définition modifiable (formulaire visuel ou JSON). */
export type FunctionDef = {
  name: string;
  description: string;
  aiAction: string;
  method: Method;
  url: string;
  headers: FnHeader[];
  params: FnParam[];
  skipSystemData: boolean;
  mapping: FnMapping[];
  readOnly: boolean;
  cache: boolean;
  maxPerConversation: number | null;
  maxPerPeriod: number | null;
  periodMinutes: number | null;
  /** Résultat plus tard : le service répond tout de suite « reçu », puis envoie le résultat sur callback_url. */
  async: boolean;
};

export type CustomFunction = FunctionDef & {
  id: number;
  createdAt: number;
  updatedAt: number;
  agentIds: number[];
  calls: number;
  failing: { count: number; lastError: string; lastAt: number } | null;
};

export type CallResult = {
  ok: boolean;
  status: number | null;
  ms: number;
  error: string | null;
  /** Corps brut de la réponse (test) ; `forAi` est ce que l'IA reçoit (après le mappage). */
  body: unknown;
  forAi: unknown;
  cached: boolean;
  request: { method: Method; url: string; body: string | null };
  /** Résultat plus tard : jeton de la tâche en attente (le résultat arrivera sur le lien de rappel). */
  job?: string;
};

// ---------- Secrets (valeurs des en-têtes) : chiffrés dans la base ----------

const key = () => createHash("sha256").update(`${process.env.AUTH_SECRET || `${process.env.ADMIN_PASSWORD ?? ""}::agent-whatsapp`}::functions`).digest();
function seal(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `enc:${[iv, c.getAuthTag(), data].map((b) => b.toString("base64url")).join(".")}`;
}
function unseal(v: string) {
  if (!v.startsWith("enc:")) return v;
  try {
    const [iv, tag, data] = v.slice(4).split(".").map((s) => Buffer.from(s, "base64url"));
    const d = createDecipheriv("aes-256-gcm", key(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString("utf8");
  } catch {
    return "";
  }
}

// ---------- Nettoyage d'une définition ----------

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const posInt = (v: unknown) => {
  const n = Math.round(Number(v));
  return v === null || v === "" || v === undefined || !Number.isFinite(n) || n <= 0 ? null : Math.min(n, 100_000);
};

/** Vérifie et nettoie une définition ; lève une erreur lisible si elle n'est pas valable. */
export function cleanDef(raw: unknown): FunctionDef {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const name = str(r.name, 64);
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) throw new Error("Nom : lettres, chiffres et _ uniquement, en commençant par une lettre (ex. statut_commande).");
  const url = str(r.url, 2000);
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("URL invalide : elle doit commencer par https:// (ou http://).");
  }
  if (!/^https?:$/.test(parsed.protocol)) throw new Error("URL invalide : elle doit commencer par https:// (ou http://).");
  const method = (METHODS as readonly string[]).includes(String(r.method).toUpperCase()) ? (String(r.method).toUpperCase() as Method) : "GET";
  const headers = (Array.isArray(r.headers) ? r.headers : [])
    .map((h) => ({ key: str((h as FnHeader)?.key, 100), value: str((h as FnHeader)?.value, 4000) }))
    .filter((h) => h.key && /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(h.key))
    .slice(0, 20);
  const seen = new Set<string>();
  const params = (Array.isArray(r.params) ? r.params : [])
    .map((p) => {
      const x = (p ?? {}) as Record<string, unknown>;
      return {
        name: str(x.name, 64),
        type: ((PARAM_TYPES as readonly string[]).includes(String(x.type)) ? x.type : "string") as ParamType,
        required: Boolean(x.required),
        description: str(x.description, 500),
        bodyPath: str(x.bodyPath, 200).replace(/^\.+|\.+$/g, ""),
      };
    })
    .filter((p) => p.name && /^[A-Za-z0-9_.-]+$/.test(p.name) && !seen.has(p.name) && seen.add(p.name))
    .slice(0, 30);
  const mapping = (Array.isArray(r.mapping) ? r.mapping : [])
    .map((m) => ({ from: str((m as FnMapping)?.from, 100), to: str((m as FnMapping)?.to, 100) || str((m as FnMapping)?.from, 100) }))
    .filter((m) => m.from)
    .slice(0, 30);
  const maxPerPeriod = posInt(r.maxPerPeriod);
  const periodMinutes = posInt(r.periodMinutes);
  if (Boolean(maxPerPeriod) !== Boolean(periodMinutes)) throw new Error("Limite par période : remplis le nombre d'exécutions ET la durée en minutes, ou aucun des deux.");
  return {
    name,
    description: str(r.description, 2000),
    aiAction: str(r.aiAction, 2000),
    method,
    url,
    headers,
    params,
    skipSystemData: Boolean(r.skipSystemData),
    mapping,
    readOnly: Boolean(r.readOnly),
    cache: Boolean(r.cache),
    maxPerConversation: posInt(r.maxPerConversation),
    maxPerPeriod,
    periodMinutes,
    async: Boolean(r.async),
  };
}

// ---------- Stockage ----------

type Row = { id: number; name: string; def: string; created_at: number; updated_at: number };

function agentIdsFor(fnId: number): number[] {
  const rows = db.prepare(`SELECT id, settings FROM agents`).all() as { id: number; settings: string | null }[];
  return rows
    .filter((a) => {
      try {
        const ids = (JSON.parse(a.settings ?? "{}") as { functionIds?: unknown }).functionIds;
        return Array.isArray(ids) && ids.map(Number).includes(fnId);
      } catch {
        return false;
      }
    })
    .map((a) => a.id);
}

function toFn(r: Row): CustomFunction {
  const def = JSON.parse(r.def) as FunctionDef;
  const since = Date.now() - 86_400_000;
  const calls = (db.prepare(`SELECT COUNT(*) AS n FROM custom_function_calls WHERE function_id = ? AND test = 0`).get(r.id) as { n: number }).n;
  // « En échec » : erreurs depuis le dernier appel réussi (sur 24 h), effacé par un appel qui marche.
  const lastOk = (db.prepare(`SELECT MAX(ts) AS t FROM custom_function_calls WHERE function_id = ? AND ok = 1 AND test = 0`).get(r.id) as { t: number | null }).t ?? 0;
  const fails = db
    .prepare(`SELECT COUNT(*) AS n, MAX(ts) AS t FROM custom_function_calls WHERE function_id = ? AND ok = 0 AND test = 0 AND ts > ?`)
    .get(r.id, Math.max(since, lastOk)) as { n: number; t: number | null };
  const lastErr = fails.n
    ? (db.prepare(`SELECT error FROM custom_function_calls WHERE function_id = ? AND ok = 0 AND test = 0 ORDER BY ts DESC LIMIT 1`).get(r.id) as { error: string | null })
    : null;
  return {
    ...def,
    async: Boolean(def.async),
    headers: def.headers.map((h) => ({ key: h.key, value: unseal(h.value) })),
    id: r.id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    agentIds: agentIdsFor(r.id),
    calls,
    failing: fails.n ? { count: fails.n, lastError: lastErr?.error ?? "", lastAt: fails.t ?? 0 } : null,
  };
}

const sealDef = (d: FunctionDef) => JSON.stringify({ ...d, headers: d.headers.map((h) => ({ key: h.key, value: h.value ? seal(h.value) : "" })) });

export function listFunctions(): CustomFunction[] {
  return (db.prepare(`SELECT * FROM custom_functions ORDER BY created_at DESC`).all() as Row[]).map(toFn);
}

export function getFunction(id: number): CustomFunction | null {
  const r = db.prepare(`SELECT * FROM custom_functions WHERE id = ?`).get(id) as Row | undefined;
  return r ? toFn(r) : null;
}

function nameTaken(name: string, exceptId: number | null) {
  const r = db.prepare(`SELECT id FROM custom_functions WHERE lower(name) = lower(?)`).get(name) as { id: number } | undefined;
  return Boolean(r && r.id !== exceptId);
}

export function createFunction(def: FunctionDef): CustomFunction {
  if (nameTaken(def.name, null)) throw new Error(`Une fonction s'appelle déjà « ${def.name} ».`);
  const now = Date.now();
  const res = db.prepare(`INSERT INTO custom_functions (name, def, created_at, updated_at) VALUES (?, ?, ?, ?)`).run(def.name, sealDef(def), now, now);
  return getFunction(Number(res.lastInsertRowid))!;
}

export function updateFunction(id: number, def: FunctionDef): CustomFunction {
  if (nameTaken(def.name, id)) throw new Error(`Une fonction s'appelle déjà « ${def.name} ».`);
  db.prepare(`UPDATE custom_functions SET name = ?, def = ?, updated_at = ? WHERE id = ?`).run(def.name, sealDef(def), Date.now(), id);
  return getFunction(id)!;
}

/** Supprime la fonction et la retire des agents qui l'utilisaient. */
export function deleteFunction(id: number) {
  db.prepare(`DELETE FROM custom_functions WHERE id = ?`).run(id);
  db.prepare(`DELETE FROM custom_function_calls WHERE function_id = ?`).run(id);
  db.prepare(`DELETE FROM custom_function_jobs WHERE function_id = ?`).run(id);
  const rows = db.prepare(`SELECT id, settings FROM agents`).all() as { id: number; settings: string | null }[];
  for (const a of rows) {
    try {
      const s = JSON.parse(a.settings ?? "{}") as { functionIds?: number[] };
      if (Array.isArray(s.functionIds) && s.functionIds.map(Number).includes(id)) {
        s.functionIds = s.functionIds.map(Number).filter((x) => x !== id);
        db.prepare(`UPDATE agents SET settings = ? WHERE id = ?`).run(JSON.stringify(s), a.id);
      }
    } catch {
      /* réglages illisibles : on n'y touche pas */
    }
  }
}

export function recentCalls(fnId: number, limit = 20) {
  return (
    db.prepare(`SELECT jid, ok, status, ms, error, test, ts FROM custom_function_calls WHERE function_id = ? ORDER BY ts DESC LIMIT ?`).all(fnId, limit) as {
      jid: string | null; ok: number; status: number | null; ms: number; error: string | null; test: number; ts: number;
    }[]
  ).map((c) => ({ ...c, ok: Boolean(c.ok), test: Boolean(c.test) }));
}

// ---------- Signature des requêtes ----------

const SIGN_KEY = "custom_functions_signing";
type Signing = { enabled: boolean; secret: string };

function readSigning(): Signing {
  const r = db.prepare(`SELECT value FROM app_settings WHERE key = ?`).get(SIGN_KEY) as { value: string } | undefined;
  try {
    const v = r ? (JSON.parse(r.value) as Signing) : null;
    return v ? { enabled: Boolean(v.enabled), secret: unseal(v.secret) } : { enabled: false, secret: "" };
  } catch {
    return { enabled: false, secret: "" };
  }
}
function writeSigning(s: Signing) {
  db.prepare(`INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(
    SIGN_KEY,
    JSON.stringify({ enabled: s.enabled, secret: s.secret ? seal(s.secret) : "" }),
  );
}

/** Réglage « Signature des requêtes » : activé ? + secret partagé (créé à la première activation). */
export function signingSettings(): Signing {
  return readSigning();
}
export function setSigning(enabled: boolean, regenerate = false): Signing {
  const cur = readSigning();
  const secret = regenerate || (enabled && !cur.secret) ? `whsec_${randomBytes(24).toString("base64url")}` : cur.secret;
  writeSigning({ enabled, secret });
  return { enabled, secret };
}

// ---------- Exécution ----------

/** Refuse les adresses internes (le serveur lui-même, le réseau privé) : la fonction doit viser un service public. */
async function assertPublicUrl(url: URL) {
  if (process.env.ALLOW_PRIVATE_FUNCTION_URLS === "true") return;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (/^(localhost|.*\.localhost|.*\.internal|.*\.local)$/i.test(host)) throw new Error("Adresse interne refusée : la fonction doit appeler un service accessible sur Internet.");
  const addrs = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
  if (!addrs.length) throw new Error(`Adresse introuvable : ${host}`);
  for (const a of addrs) {
    const v4 = a.replace(/^::ffff:/, "");
    if (
      /^(127\.|10\.|0\.|169\.254\.|192\.168\.)/.test(v4) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(v4) ||
      /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(v4) ||
      a === "::1" ||
      /^f[cd]/i.test(a) ||
      /^fe80/i.test(a)
    ) {
      throw new Error("Adresse interne refusée : la fonction doit appeler un service accessible sur Internet.");
    }
  }
}

function setPath(obj: Record<string, unknown>, path: string, value: unknown) {
  const keys = path.split(".").filter(Boolean);
  let cur = obj;
  keys.slice(0, -1).forEach((k) => {
    if (!cur[k] || typeof cur[k] !== "object") cur[k] = {};
    cur = cur[k] as Record<string, unknown>;
  });
  cur[keys.at(-1)!] = value;
}

function coerce(p: FnParam, v: unknown): unknown {
  if (v === undefined || v === null || v === "") return undefined;
  if (p.type === "number") {
    const n = Number(String(v).replace(",", "."));
    if (!Number.isFinite(n)) throw new Error(`« ${p.name} » doit être un nombre.`);
    return n;
  }
  if (p.type === "boolean") return v === true || /^(true|vrai|oui|yes|1)$/i.test(String(v));
  if (p.type === "array") {
    if (Array.isArray(v)) return v;
    const s = String(v).trim();
    if (s.startsWith("[")) {
      try {
        const a = JSON.parse(s);
        if (Array.isArray(a)) return a;
      } catch {
        /* liste écrite à la main : séparée par des virgules */
      }
    }
    return s.split(",").map((x) => x.trim()).filter(Boolean).map((x) => (/^-?\d+(\.\d+)?$/.test(x) ? Number(x) : x));
  }
  return typeof v === "string" ? v : JSON.stringify(v);
}

export type CallContext = { agent: Agent | null; jid: string | null; test: boolean };

function systemData(ctx: CallContext) {
  const chat = ctx.jid ? getChat(ctx.jid) : null;
  const channel = chat ? (chat.channel === "whatsapp" ? "whatsapp_web" : chat.channel === "web" ? "chat-widget" : chat.channel) : null;
  return {
    contactId: chat?.jid ?? null,
    campaignId: ctx.agent ? `agent:${ctx.agent.id}` : null,
    agentId: ctx.agent?.id ?? null,
    channel,
    contact: chat
      ? { id: chat.jid, name: chat.customName ?? chat.name, phone: chat.phone, email: chat.email, tags: chat.tags, notes: chat.notes, channel: chat.channel }
      : null,
    campaign: ctx.agent ? { id: ctx.agent.id, name: ctx.agent.name, role: ctx.agent.role, language: ctx.agent.language, website: ctx.agent.website } : null,
    test: ctx.test,
  };
}

const MAX_BODY = 200_000;
const AI_LIMIT = 6_000;

/** Exécute la fonction avec les valeurs données (test ou appel de l'IA). Ne lève pas : renvoie l'erreur. */
export async function runFunction(fn: CustomFunction | (FunctionDef & { id?: number }), rawArgs: Record<string, unknown>, ctx: CallContext): Promise<CallResult> {
  const started = Date.now();
  const fail = (error: string, status: number | null = null, body: unknown = null, request: CallResult["request"] = { method: fn.method, url: fn.url, body: null }): CallResult => ({
    ok: false, status, ms: Date.now() - started, error, body, forAi: null, cached: false, request,
  });

  // 1. Valeurs d'entrée : obligatoires présentes, types convertis.
  const args: Record<string, unknown> = {};
  try {
    for (const p of fn.params) {
      const v = coerce(p, rawArgs[p.name]);
      if (v === undefined) {
        if (p.required) return fail(`Valeur obligatoire manquante : « ${p.name} ». Demande-la au client avant d'appeler la fonction.`);
        continue;
      }
      args[p.name] = v;
    }
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
  const argsHash = createHash("sha256").update(JSON.stringify(Object.entries(args).sort())).digest("hex").slice(0, 32);
  const fnId = "id" in fn && fn.id ? fn.id : null;

  // 2. Limites d'exécution et cache (vraies conversations seulement).
  if (fnId && ctx.jid && !ctx.test) {
    if (fn.cache) {
      const prev = db
        .prepare(`SELECT result FROM custom_function_calls WHERE function_id = ? AND jid = ? AND args_hash = ? AND ok = 1 AND test = 0 ORDER BY ts DESC LIMIT 1`)
        .get(fnId, ctx.jid, argsHash) as { result: string | null } | undefined;
      if (prev?.result) {
        const data = JSON.parse(prev.result);
        return { ok: true, status: 200, ms: 0, error: null, body: data, forAi: data, cached: true, request: { method: fn.method, url: fn.url, body: null } };
      }
    }
    if (fn.maxPerConversation) {
      const n = (db.prepare(`SELECT COUNT(*) AS n FROM custom_function_calls WHERE function_id = ? AND jid = ? AND test = 0`).get(fnId, ctx.jid) as { n: number }).n;
      if (n >= fn.maxPerConversation) return fail(`Limite atteinte : cette fonction a déjà été exécutée ${n} fois dans cette discussion.`);
    }
    if (fn.maxPerPeriod && fn.periodMinutes) {
      const n = (
        db.prepare(`SELECT COUNT(*) AS n FROM custom_function_calls WHERE function_id = ? AND test = 0 AND ts > ?`).get(fnId, Date.now() - fn.periodMinutes * 60_000) as { n: number }
      ).n;
      if (n >= fn.maxPerPeriod) return fail(`Limite atteinte : ${fn.maxPerPeriod} exécutions maximum en ${fn.periodMinutes} minutes.`);
    }
  }

  // 3. Construction de la requête.
  const url = new URL(fn.url);
  // Résultat plus tard : un lien de rappel à usage unique, valable 24 h, donné au service.
  const job = fn.async ? createJob(fnId, fn.name, ctx) : null;
  if (job && fn.method === "GET") url.searchParams.set("callback_url", job.url);
  const body: Record<string, unknown> = {};
  for (const p of fn.params) {
    if (!(p.name in args)) continue;
    if (p.type === "query_param" || fn.method === "GET") url.searchParams.set(p.name, Array.isArray(args[p.name]) ? (args[p.name] as unknown[]).join(",") : String(args[p.name]));
    else setPath(body, p.bodyPath || p.name, args[p.name]);
  }
  const headers: Record<string, string> = {};
  for (const h of fn.headers) if (h.key && h.value) headers[h.key] = h.value;
  const ctype = Object.entries(headers).find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? "application/json";
  let payload: string | null = null;
  if (fn.method !== "GET") {
    if (!fn.skipSystemData) body.system = systemData(ctx);
    if (job) body.callback_url = job.url;
    if (/x-www-form-urlencoded/i.test(ctype)) {
      const form = new URLSearchParams();
      for (const [k, v] of Object.entries(body)) form.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
      payload = form.toString();
    } else {
      payload = JSON.stringify(body);
    }
    if (!Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) headers["Content-Type"] = "application/json";
  }
  const signing = readSigning();
  if (signing.enabled && signing.secret) {
    const ts = Math.floor(Date.now() / 1000).toString();
    headers["X-Stark-Timestamp"] = ts;
    headers["X-Stark-Signature"] = `sha256=${createHmac("sha256", signing.secret).update(`${ts}.${payload ?? ""}`).digest("hex")}`;
  }
  headers["User-Agent"] = "StarkMarketing-Functions/1.0";
  const request = { method: fn.method, url: url.toString(), body: payload };

  // 4. Appel (30 s maximum), sans suivre les redirections vers une autre adresse.
  let res: Response;
  try {
    await assertPublicUrl(url);
    res = await fetch(url, { method: fn.method, headers, body: payload, redirect: "manual", signal: AbortSignal.timeout(30_000) });
  } catch (err) {
    const msg = err instanceof Error ? (err.name === "TimeoutError" ? "Délai dépassé : le service n'a pas répondu en 30 secondes." : err.message) : String(err);
    return record(fail(msg, null, null, request));
  }
  const text = (await res.text().catch(() => "")).slice(0, MAX_BODY);
  let data: unknown = text;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* réponse texte : transmise telle quelle */
  }
  if (res.status >= 300 && res.status < 400) return record(fail(`Redirection (${res.status}) non suivie : utilise l'adresse finale du service.`, res.status, data, request));
  if (!res.ok) return record(fail(`Le service a répondu ${res.status}${res.statusText ? ` ${res.statusText}` : ""}.`, res.status, data, request));

  // Résultat plus tard : le service a bien reçu la demande ; le vrai résultat arrivera sur le lien de rappel.
  if (job) {
    db.prepare(`UPDATE custom_function_jobs SET status = 'pending' WHERE token = ?`).run(job.token);
    return record({ ok: true, status: res.status, ms: Date.now() - started, error: null, body: data, forAi: { statut: "en_cours" }, cached: false, request, job: job.token });
  }

  // 5. Mappage : seulement les champs choisis, sinon toute la réponse.
  let forAi: unknown = data;
  if (fn.mapping.length && data && typeof data === "object" && !Array.isArray(data)) {
    const src = data as Record<string, unknown>;
    forAi = Object.fromEntries(fn.mapping.map((m) => [m.to || m.from, src[m.from] ?? null]));
  }
  return record({ ok: true, status: res.status, ms: Date.now() - started, error: null, body: data, forAi, cached: false, request });

  function record(r: CallResult): CallResult {
    if (job && !r.ok) db.prepare(`UPDATE custom_function_jobs SET status = 'failed', error = ?, done_at = ? WHERE token = ?`).run(r.error, Date.now(), job.token);
    if (fnId) {
      db.prepare(
        `INSERT INTO custom_function_calls (function_id, jid, agent_id, args_hash, args, ok, status, ms, error, result, test, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        fnId,
        ctx.jid,
        ctx.agent?.id ?? null,
        argsHash,
        JSON.stringify(args).slice(0, 4000),
        r.ok ? 1 : 0,
        r.status,
        r.ms,
        r.error,
        r.ok ? JSON.stringify(r.forAi).slice(0, 50_000) : null,
        ctx.test ? 1 : 0,
        Date.now(),
      );
      // Trois échecs en 24 h dans de vraies discussions : alerte dans le journal des erreurs.
      if (!r.ok && !ctx.test) {
        const n = (
          db.prepare(`SELECT COUNT(*) AS n FROM custom_function_calls WHERE function_id = ? AND ok = 0 AND test = 0 AND ts > ?`).get(fnId, Date.now() - 86_400_000) as { n: number }
        ).n;
        if (n >= 3) logError("APP-3007", { detail: `${fn.name} : ${r.error ?? "échec"}`, jid: ctx.jid });
      }
    }
    return r;
  }
}

// ---------- Côté IA ----------

/** Fonctions qu'un agent peut appeler. */
export function functionsForAgent(agent: Agent): CustomFunction[] {
  const ids = new Set(agent.settings.functionIds ?? []);
  return ids.size ? listFunctions().filter((f) => ids.has(f.id)) : [];
}

/** Paragraphe du prompt qui explique à l'IA les fonctions disponibles et comment les appeler. */
export function functionsPrompt(agent: Agent): string {
  const fns = functionsForAgent(agent);
  if (!fns.length) return "";
  const lines = fns.map((f) => {
    const params = f.params.length
      ? f.params.map((p) => `      · ${p.name} (${p.type === "query_param" ? "string" : p.type}${p.required ? ", obligatoire" : ", facultatif"})${p.description ? ` : ${p.description}` : ""}`).join("\n")
      : "      · aucun paramètre";
    return `  - ${f.name} : ${f.description || "(pas de description)"}\n${params}`;
  });
  return `Fonctions que tu peux appeler pour obtenir des informations à jour ou agir dans les outils de l'entreprise :
${lines.join("\n")}
Pour appeler une fonction, écris UNIQUEMENT la ligne [[FONCTION: nom {"paramètre": "valeur"}]] (JSON valide, sans autre texte). \
Tu recevras le résultat, puis tu écriras ta réponse au client. Si une valeur obligatoire manque, demande-la d'abord au client. \
N'invente jamais un résultat : sans appel réussi, dis que tu vérifies ou qu'un membre de l'équipe reviendra vers lui.`;
}

const CALL_RE = /\[\[\s*FONCTION\s*:\s*([A-Za-z][A-Za-z0-9_]*)\s*(\{[\s\S]*?\})?\s*\]\]/i;

/** Cherche un appel de fonction dans la réponse de l'IA. */
export function findFunctionCall(reply: string): { name: string; args: Record<string, unknown>; bad: boolean } | null {
  const m = reply.match(CALL_RE);
  if (!m) return null;
  if (!m[2]) return { name: m[1], args: {}, bad: false };
  try {
    const a = JSON.parse(m[2]);
    return { name: m[1], args: a && typeof a === "object" && !Array.isArray(a) ? a : {}, bad: false };
  } catch {
    return { name: m[1], args: {}, bad: true };
  }
}

/** Retire les appels de fonction restés dans un texte destiné au client. */
export const stripFunctionCalls = (text: string) => text.replace(new RegExp(CALL_RE.source, "gi"), "").trim();

export type FunctionTrace = { name: string; ok: boolean; status: number | null; ms: number; error: string | null; cached: boolean; result: unknown; pending?: boolean };

/** Message système donné à l'IA après un appel : résultat + consigne « que faire du résultat ». */
export function resultMessage(fn: CustomFunction | null, name: string, r: CallResult | null, badJson: boolean): string {
  if (!fn) return `La fonction « ${name} » n'existe pas ou ne t'est pas autorisée. Réponds au client sans elle, sans inventer d'information.`;
  if (badJson) return `L'appel de « ${name} » était mal écrit (JSON invalide). Réécris l'appel correctement, ou réponds au client sans la fonction.`;
  if (!r?.ok) {
    return `La fonction « ${name} » a échoué : ${r?.error ?? "erreur inconnue"}. N'invente aucun résultat. Si une information manque, demande-la au client ; sinon dis-lui simplement que tu rencontres un souci technique pour vérifier, et propose qu'un membre de l'équipe revienne vers lui.`;
  }
  if (r.job) {
    return `La fonction « ${name} » a bien été lancée, mais son résultat arrivera plus tard (tâche longue). \
Dis au client, en une phrase, que tu t'en occupes et que tu reviens vers lui dans ce fil dès que tu as la réponse. \
N'invente aucun résultat et ne rappelle pas cette fonction.`;
  }
  let json = JSON.stringify(r.forAi);
  if (json.length > AI_LIMIT) json = `${json.slice(0, AI_LIMIT)}… (tronqué)`;
  return `Résultat de la fonction « ${name} » : ${json}
${fn.aiAction ? `Ce que tu dois en faire : ${fn.aiAction}\n` : ""}Écris maintenant ta réponse au client à partir de ce résultat (pas de nouvel appel, sauf s'il en faut vraiment un autre).`;
}

/**
 * Boucle d'appel : l'IA répond ; si elle demande une fonction, on l'exécute, on lui donne le résultat
 * et elle répond de nouveau (3 appels au plus par réponse). Renvoie la réponse finale (sans appel)
 * et la conversation complétée des résultats, pour un éventuel nouvel essai.
 * `readOnlyOnly` : brouillon préparé pour un humain → seules les fonctions en lecture seule s'exécutent.
 */
export async function resolveFunctions(
  agent: Agent,
  messages: ChatMessage[],
  ctx: CallContext & { readOnlyOnly?: boolean },
  generate: (m: ChatMessage[]) => Promise<string>,
): Promise<{ reply: string; messages: ChatMessage[]; traces: FunctionTrace[] }> {
  const fns = functionsForAgent(agent);
  const traces: FunctionTrace[] = [];
  let msgs = messages;
  for (let round = 0; ; round++) {
    const reply = await generate(msgs);
    const call = fns.length ? findFunctionCall(reply) : null;
    if (!call || round >= 3) return { reply: stripFunctionCalls(reply), messages: msgs, traces };
    const fn = fns.find((f) => f.name.toLowerCase() === call.name.toLowerCase()) ?? null;
    let r: CallResult | null = null;
    if (fn && !call.bad) {
      r =
        ctx.readOnlyOnly && !fn.readOnly
          ? {
              ok: false,
              status: null,
              ms: 0,
              error: "Non exécutée pendant un brouillon (la fonction n'est pas en lecture seule) : elle s'exécutera quand l'IA répondra elle-même.",
              body: null,
              forAi: null,
              cached: false,
              request: { method: fn.method, url: fn.url, body: null },
            }
          : await runFunction(fn, call.args, ctx);
      traces.push({ name: fn.name, ok: r.ok, status: r.status, ms: r.ms, error: r.error, cached: r.cached, result: r.ok ? (r.job ? r.body : r.forAi) : r.body, pending: Boolean(r.job) });
    } else {
      traces.push({ name: call.name, ok: false, status: null, ms: 0, error: fn ? "Appel mal écrit (JSON invalide)" : "Fonction inconnue ou non autorisée pour cet agent", cached: false, result: null });
    }
    msgs = [...msgs, { role: "assistant", content: reply.trim() }, { role: "system", content: resultMessage(fn, call.name, r, call.bad) }];
  }
}

// ---------- Résultat plus tard (lien de rappel) ----------

const JOB_TTL = 24 * 3_600_000;
const JOB_MAX = 200_000;

export type FunctionJob = {
  token: string;
  functionId: number | null;
  functionName: string;
  jid: string | null;
  agentId: number | null;
  test: boolean;
  status: "creating" | "pending" | "done" | "failed" | "expired";
  result: unknown;
  error: string | null;
  createdAt: number;
  doneAt: number | null;
};

type JobRow = {
  token: string; function_id: number | null; function_name: string; jid: string | null; agent_id: number | null; test: number;
  status: FunctionJob["status"]; result: string | null; error: string | null; created_at: number; done_at: number | null;
};

const callbackUrl = (token: string) => `${appUrl()}/api/public/fonctions/callback/${token}`;

function createJob(fnId: number | null, name: string, ctx: CallContext) {
  const token = randomBytes(24).toString("base64url");
  db.prepare(
    `INSERT INTO custom_function_jobs (token, function_id, function_name, jid, agent_id, test, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'creating', ?)`,
  ).run(token, fnId, name, ctx.jid, ctx.agent?.id ?? null, ctx.test ? 1 : 0, Date.now());
  // Ménage : les tâches de plus de 7 jours.
  db.prepare(`DELETE FROM custom_function_jobs WHERE created_at < ?`).run(Date.now() - 7 * 86_400_000);
  return { token, url: callbackUrl(token) };
}

export function getJob(token: string): FunctionJob | null {
  const r = db.prepare(`SELECT * FROM custom_function_jobs WHERE token = ?`).get(token) as JobRow | undefined;
  if (!r) return null;
  const expired = (r.status === "pending" || r.status === "creating") && Date.now() - r.created_at > JOB_TTL;
  return {
    token: r.token,
    functionId: r.function_id,
    functionName: r.function_name,
    jid: r.jid,
    agentId: r.agent_id,
    test: Boolean(r.test),
    status: expired ? "expired" : r.status,
    result: r.result ? JSON.parse(r.result) : null,
    error: r.error,
    createdAt: r.created_at,
    doneAt: r.done_at,
  };
}

/**
 * Le service renvoie le résultat sur le lien de rappel. Usage unique : un second envoi est refusé.
 * Renvoie la tâche terminée et ce que l'IA doit recevoir (après le mappage de la fonction).
 */
export function completeJob(token: string, payload: unknown): { job: FunctionJob; fn: CustomFunction | null; forAi: unknown } {
  const job = getJob(token);
  if (!job) throw Object.assign(new Error("Lien de rappel inconnu."), { status: 404 });
  if (job.status === "expired") throw Object.assign(new Error("Lien de rappel expiré (24 h)."), { status: 410 });
  if (job.status === "done") throw Object.assign(new Error("Résultat déjà reçu pour ce lien."), { status: 409 });
  if (job.status === "failed") throw Object.assign(new Error("La demande d'origine a échoué : ce lien n'attend plus de résultat."), { status: 409 });
  const fn = job.functionId ? getFunction(job.functionId) : null;
  let forAi: unknown = payload;
  if (fn?.mapping.length && payload && typeof payload === "object" && !Array.isArray(payload)) {
    const src = payload as Record<string, unknown>;
    forAi = Object.fromEntries(fn.mapping.map((m) => [m.to || m.from, src[m.from] ?? null]));
  }
  const stored = JSON.stringify(forAi ?? null);
  if (stored.length > JOB_MAX) throw Object.assign(new Error("Résultat trop volumineux (200 Ko maximum)."), { status: 413 });
  const res = db
    .prepare(`UPDATE custom_function_jobs SET status = 'done', result = ?, done_at = ? WHERE token = ? AND status IN ('creating', 'pending')`)
    .run(stored, Date.now(), token);
  if (!res.changes) throw Object.assign(new Error("Résultat déjà reçu pour ce lien."), { status: 409 });
  return { job: getJob(token)!, fn, forAi };
}

/** Message donné à l'IA quand le résultat d'une tâche longue arrive. */
export function lateResultMessage(fn: CustomFunction | null, name: string, forAi: unknown): string {
  let json = JSON.stringify(forAi);
  if (json.length > AI_LIMIT) json = `${json.slice(0, AI_LIMIT)}… (tronqué)`;
  return `Le résultat de la fonction « ${name} », que tu avais lancée plus tôt dans cette discussion, vient d'arriver : ${json}
${fn?.aiAction ? `Ce que tu dois en faire : ${fn.aiAction}\n` : ""}Écris maintenant au client le message qui lui donne ce résultat (il l'attend). N'invente rien qui ne soit pas dans le résultat.`;
}

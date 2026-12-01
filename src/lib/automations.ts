import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
import { generateReply } from "./ai";
import { appUrl } from "./auth";
import { emitAuto, onAutoEvent, type AutoEvent } from "./automation-bus";
import {
  DEFAULT_AUTOMATION_SETTINGS,
  durationMs,
  fillTemplate,
  graphProblems,
  nodeDef,
  type Automation,
  type AutomationSettings,
  type Graph,
  type GraphNode,
  type Run,
  type RunStatus,
  type RunStep,
} from "./automation-types";
import { db, getChat, getMessages, setAiPaused, setChatAgent, updateChat } from "./db";
import { logError } from "./error-log";
import { aiPausedAll } from "./general-settings";
import { channelAgent } from "./routing";

/**
 * Moteur des automatisations : un déclencheur (événement de l'appli, planification, webhook, exécution manuelle)
 * lance une exécution qui parcourt le schéma bloc par bloc. Les délais et les attentes de réponse sont
 * enregistrés en base : une exécution reprend même après un redémarrage du serveur.
 */

db.exec(`
  CREATE TABLE IF NOT EXISTS automations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    enabled INTEGER NOT NULL DEFAULT 0,
    folder TEXT,
    graph TEXT NOT NULL DEFAULT '{"nodes":[],"edges":[]}',
    settings TEXT NOT NULL DEFAULT '{}',
    webhook_key TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS automation_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    automation_id INTEGER NOT NULL,
    status TEXT NOT NULL,
    trigger TEXT NOT NULL,
    jid TEXT,
    data TEXT NOT NULL DEFAULT '{}',
    outputs TEXT NOT NULL DEFAULT '{}',
    steps TEXT NOT NULL DEFAULT '[]',
    pending TEXT NOT NULL DEFAULT '[]',
    wait TEXT,
    resume_at INTEGER,
    test INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    started_at INTEGER NOT NULL,
    finished_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS automation_runs_auto ON automation_runs (automation_id, started_at);
  CREATE INDEX IF NOT EXISTS automation_runs_wait ON automation_runs (status, resume_at);
  CREATE TABLE IF NOT EXISTS automation_fired (automation_id INTEGER NOT NULL, key TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (automation_id, key));
`);

const parse = <T>(raw: unknown, fallback: T): T => {
  try {
    return raw ? (JSON.parse(String(raw)) as T) : fallback;
  } catch {
    return fallback;
  }
};

// ---------- Automatisations ----------

type Row = { id: number; name: string; description: string | null; enabled: number; folder: string | null; graph: string; settings: string; webhook_key: string; created_at: number; updated_at: number };

function withSettings(raw: unknown): AutomationSettings {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<AutomationSettings>;
  return {
    reentry: s.reentry ?? DEFAULT_AUTOMATION_SETTINGS.reentry,
    stopOnReply: s.stopOnReply ?? DEFAULT_AUTOMATION_SETTINGS.stopOnReply,
    quietHours: s.quietHours ?? DEFAULT_AUTOMATION_SETTINGS.quietHours,
    activeHours: { ...DEFAULT_AUTOMATION_SETTINGS.activeHours, ...(s.activeHours ?? {}) },
  };
}

const toAutomation = (r: Row): Automation => ({
  id: r.id,
  name: r.name,
  description: r.description,
  enabled: !!r.enabled,
  folder: r.folder,
  graph: parse<Graph>(r.graph, { nodes: [], edges: [] }),
  settings: withSettings(parse(r.settings, {})),
  webhookKey: r.webhook_key,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function listAutomations(): Automation[] {
  const stats = new Map(
    (
      db
        .prepare(
          `SELECT automation_id AS id, COUNT(*) AS n, MAX(started_at) AS last, SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
           FROM automation_runs WHERE test = 0 GROUP BY automation_id`,
        )
        .all() as { id: number; n: number; last: number; failed: number }[]
    ).map((s) => [s.id, s]),
  );
  return (db.prepare(`SELECT * FROM automations ORDER BY updated_at DESC`).all() as Row[]).map((r) => {
    const s = stats.get(r.id);
    return { ...toAutomation(r), runs: s?.n ?? 0, lastRunAt: s?.last ?? null, failed: s?.failed ?? 0 };
  });
}

export function getAutomation(id: number): Automation | null {
  const r = db.prepare(`SELECT * FROM automations WHERE id = ?`).get(id) as Row | undefined;
  return r ? toAutomation(r) : null;
}

export function automationByWebhook(key: string): Automation | null {
  const r = db.prepare(`SELECT * FROM automations WHERE webhook_key = ?`).get(key) as Row | undefined;
  return r ? toAutomation(r) : null;
}

function cleanGraph(raw: unknown): Graph {
  const g = (raw && typeof raw === "object" ? raw : {}) as Partial<Graph>;
  const nodes = (Array.isArray(g.nodes) ? g.nodes : [])
    .filter((n) => n && typeof n.id === "string" && nodeDef(String(n.kind)))
    .slice(0, 100)
    .map((n) => ({
      id: String(n.id).slice(0, 40),
      kind: String(n.kind),
      label: n.label ? String(n.label).slice(0, 80) : undefined,
      notes: n.notes ? String(n.notes).slice(0, 1000) : undefined,
      position: { x: Number(n.position?.x) || 0, y: Number(n.position?.y) || 0 },
      config: n.config && typeof n.config === "object" ? n.config : {},
    }));
  const ids = new Set(nodes.map((n) => n.id));
  const edges = (Array.isArray(g.edges) ? g.edges : [])
    .filter((e) => e && ids.has(String(e.source)) && ids.has(String(e.target)) && e.source !== e.target)
    .slice(0, 300)
    .map((e) => ({ id: String(e.id).slice(0, 80), source: String(e.source), target: String(e.target), handle: e.handle ? String(e.handle) : undefined }));
  return { nodes, edges };
}

export type AutomationInput = { name?: string; description?: string | null; enabled?: boolean; folder?: string | null; graph?: unknown; settings?: Partial<AutomationSettings> };

export function createAutomation(input: AutomationInput = {}): Automation {
  const now = Date.now();
  const r = db
    .prepare(`INSERT INTO automations (name, description, enabled, folder, graph, settings, webhook_key, created_at, updated_at) VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?)`)
    .run(
      (input.name ?? "").trim().slice(0, 100) || "Automatisation sans titre",
      input.description?.trim().slice(0, 500) || null,
      input.folder?.trim().slice(0, 60) || null,
      JSON.stringify(cleanGraph(input.graph)),
      JSON.stringify(withSettings(input.settings)),
      randomBytes(18).toString("base64url"),
      now,
      now,
    );
  return getAutomation(Number(r.lastInsertRowid))!;
}

export function updateAutomation(id: number, input: AutomationInput): Automation {
  const cur = getAutomation(id);
  if (!cur) throw new Error("Automatisation introuvable");
  const graph = input.graph !== undefined ? cleanGraph(input.graph) : cur.graph;
  const enabled = input.enabled ?? cur.enabled;
  if (enabled) {
    const problems = graphProblems(graph);
    if (problems.length) throw new Error(`Impossible d'activer : ${problems[0]}`);
  }
  db.prepare(`UPDATE automations SET name = ?, description = ?, enabled = ?, folder = ?, graph = ?, settings = ?, updated_at = ? WHERE id = ?`).run(
    input.name !== undefined ? input.name.trim().slice(0, 100) || "Automatisation sans titre" : cur.name,
    input.description !== undefined ? input.description?.trim().slice(0, 500) || null : cur.description,
    enabled ? 1 : 0,
    input.folder !== undefined ? input.folder?.trim().slice(0, 60) || null : cur.folder,
    JSON.stringify(graph),
    JSON.stringify(input.settings ? withSettings({ ...cur.settings, ...input.settings }) : cur.settings),
    Date.now(),
    id,
  );
  // Désactivée : les exécutions en attente (délais, attentes de réponse) sont annulées.
  if (!enabled && cur.enabled) db.prepare(`UPDATE automation_runs SET status = 'cancelled', error = 'Automatisation désactivée', finished_at = ? WHERE automation_id = ? AND status = 'waiting'`).run(Date.now(), id);
  return getAutomation(id)!;
}

export function duplicateAutomation(id: number): Automation {
  const a = getAutomation(id);
  if (!a) throw new Error("Automatisation introuvable");
  return createAutomation({ name: `${a.name} (copie)`, description: a.description, folder: a.folder, graph: a.graph, settings: a.settings });
}

/** Supprime l'automatisation et son historique (aucun contact ni message n'est touché). */
export function deleteAutomation(id: number) {
  db.prepare(`DELETE FROM automation_runs WHERE automation_id = ?`).run(id);
  db.prepare(`DELETE FROM automation_fired WHERE automation_id = ?`).run(id);
  db.prepare(`DELETE FROM automations WHERE id = ?`).run(id);
}

// ---------- Exécutions ----------

type RunRow = {
  id: number;
  automation_id: number;
  status: RunStatus;
  trigger: string;
  jid: string | null;
  data: string;
  outputs: string;
  steps: string;
  pending: string;
  wait: string | null;
  resume_at: number | null;
  test: number;
  error: string | null;
  started_at: number;
  finished_at: number | null;
};

type Wait = { kind: "delay" | "quiet" | "reply"; nodeId?: string; replied?: string[]; timeout?: string[] };

function contactName(jid: string | null) {
  if (!jid) return null;
  const c = getChat(jid);
  return c ? (c.customName ?? c.name ?? (c.phone ? `+${c.phone}` : "Visiteur du site")) : null;
}

const toRun = (r: RunRow): Run => ({
  id: r.id,
  automationId: r.automation_id,
  status: r.status,
  trigger: r.trigger,
  jid: r.jid,
  contactName: contactName(r.jid),
  data: parse(r.data, {}),
  steps: parse<RunStep[]>(r.steps, []),
  test: !!r.test,
  error: r.error,
  resumeAt: r.resume_at,
  startedAt: r.started_at,
  finishedAt: r.finished_at,
});

export function listRuns(automationId: number, status?: string, limit = 100): Run[] {
  const rows = status
    ? (db.prepare(`SELECT * FROM automation_runs WHERE automation_id = ? AND status = ? ORDER BY id DESC LIMIT ?`).all(automationId, status, limit) as RunRow[])
    : (db.prepare(`SELECT * FROM automation_runs WHERE automation_id = ? ORDER BY id DESC LIMIT ?`).all(automationId, limit) as RunRow[]);
  return rows.map(toRun);
}

export function getRun(id: number): Run | null {
  const r = db.prepare(`SELECT * FROM automation_runs WHERE id = ?`).get(id) as RunRow | undefined;
  return r ? toRun(r) : null;
}

export function cancelRun(id: number) {
  db.prepare(`UPDATE automation_runs SET status = 'cancelled', error = 'Annulée à la main', finished_at = ? WHERE id = ? AND status IN ('waiting', 'running')`).run(Date.now(), id);
}

/** Variables disponibles pour les blocs : contact, message, déclencheur, résultats des étapes. */
function contextFor(jid: string | null, data: Record<string, unknown>, outputs: Record<string, unknown>) {
  const chat = jid ? getChat(jid) : null;
  const name = chat ? (chat.customName ?? chat.name ?? (chat.phone ? `+${chat.phone}` : "")) : "";
  const contact = chat
    ? {
        name,
        firstName: name.startsWith("+") ? "" : name.split(/\s+/)[0],
        phone: chat.phone ? `+${chat.phone}` : "",
        email: chat.email ?? "",
        channel: chat.channel,
        tags: chat.tags.join(", "),
        link: `${appUrl()}/?c=${encodeURIComponent(chat.jid)}`,
      }
    : {};
  return { ...data, contact, trigger: data, nodes: outputs, now: new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris" }) };
}

// Profondeur : une automatisation qui en déclenche une autre (tag ajouté → autre automatisation…) est limitée.
const depth = new AsyncLocalStorage<number>();
const MAX_DEPTH = 3;
const MAX_STEPS = 150;
const running = new Set<number>();

function startRun(a: Automation, trigger: string, jid: string | null, data: Record<string, unknown>, opts: { test?: boolean; startNodes: string[] }): number {
  const now = Date.now();
  const r = db
    .prepare(`INSERT INTO automation_runs (automation_id, status, trigger, jid, data, pending, test, started_at) VALUES (?, 'running', ?, ?, ?, ?, ?, ?)`)
    .run(a.id, trigger, jid, JSON.stringify(data), JSON.stringify(opts.startNodes), opts.test ? 1 : 0, now);
  const id = Number(r.lastInsertRowid);
  const d = (depth.getStore() ?? 0) + 1;
  setTimeout(() => void depth.run(d, () => advance(id)), 0);
  return id;
}

/** Les blocs qui suivent un bloc (selon la sortie choisie : oui/non, a répondu/pas de réponse…). */
function nextOf(graph: Graph, nodeId: string, handle?: string): string[] {
  return graph.edges.filter((e) => e.source === nodeId && (handle ? e.handle === handle : !e.handle || e.handle === "out")).map((e) => e.target);
}

function save(id: number, patch: Partial<Pick<RunRow, "status" | "outputs" | "steps" | "pending" | "wait" | "resume_at" | "error" | "finished_at">>) {
  const keys = Object.keys(patch) as (keyof typeof patch)[];
  if (!keys.length) return;
  db.prepare(`UPDATE automation_runs SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...keys.map((k) => patch[k] ?? null), id);
}

/** Prochain 8 h du matin à Paris (fin des heures creuses). */
function nextMorning(): number {
  const now = Date.now();
  for (let h = 1; h <= 24; h++) {
    const t = now + h * 3_600_000;
    const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Paris" }).format(t));
    if (hour === 8) return t - (t % 3_600_000);
  }
  return now + 3_600_000;
}
const parisHour = () => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Paris" }).format(Date.now()));
const quietNow = () => {
  const h = parisHour();
  return h >= 20 || h < 8;
};

type StepResult = { output?: Record<string, unknown>; handle?: string; wait?: { until: number; kind: "delay" | "reply"; replied?: string[]; timeout?: string[] }; skipped?: string };

async function advance(runId: number) {
  if (running.has(runId)) return;
  running.add(runId);
  try {
    const row = db.prepare(`SELECT * FROM automation_runs WHERE id = ?`).get(runId) as RunRow | undefined;
    if (!row || row.status !== "running") return;
    const a = getAutomation(row.automation_id);
    if (!a) return save(runId, { status: "cancelled", error: "Automatisation supprimée", finished_at: Date.now() });
    const test = !!row.test;
    const data = parse<Record<string, unknown>>(row.data, {});
    const outputs = parse<Record<string, unknown>>(row.outputs, {});
    const steps = parse<RunStep[]>(row.steps, []);
    const pending = parse<string[]>(row.pending, []);

    while (pending.length) {
      if (steps.length >= MAX_STEPS) throw new Error(`Plus de ${MAX_STEPS} étapes : boucle probable dans le schéma.`);
      const nodeId = pending.shift()!;
      const node = a.graph.nodes.find((n) => n.id === nodeId);
      const def = node ? nodeDef(node.kind) : null;
      if (!node || !def) continue;
      const label = node.label || def.label;

      // Heures creuses : les messages attendent 8 h (les autres étapes passent tout de suite).
      if (def.sends && a.settings.quietHours && !test && quietNow()) {
        pending.unshift(nodeId);
        steps.push({ nodeId, label, kind: node.kind, status: "waiting", at: Date.now(), output: { message: "Heures creuses : envoi à 8 h" } });
        return save(runId, { status: "waiting", steps: JSON.stringify(steps), pending: JSON.stringify(pending), wait: JSON.stringify({ kind: "quiet" } satisfies Wait), resume_at: nextMorning() });
      }

      const ctx = contextFor(row.jid, data, outputs);
      let res: StepResult;
      try {
        res = await execute(node, row.jid, ctx, { test, data, automationId: a.id });
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        steps.push({ nodeId, label, kind: node.kind, status: "failed", at: Date.now(), error });
        save(runId, { status: "failed", steps: JSON.stringify(steps), outputs: JSON.stringify(outputs), pending: "[]", error: `${label} : ${error}`, finished_at: Date.now() });
        if (!test) logError("APP-8101", { detail: `${a.name} → ${label} : ${error}`, jid: row.jid });
        return;
      }
      if (res.output) outputs[nodeId] = res.output;
      if (res.wait) {
        steps.push({ nodeId, label, kind: node.kind, status: "waiting", at: Date.now(), output: res.output });
        const wait: Wait = res.wait.kind === "reply" ? { kind: "reply", nodeId, replied: res.wait.replied, timeout: res.wait.timeout } : { kind: "delay", nodeId };
        const rest = res.wait.kind === "delay" ? [...nextOf(a.graph, nodeId), ...pending] : pending;
        return save(runId, { status: "waiting", steps: JSON.stringify(steps), outputs: JSON.stringify(outputs), pending: JSON.stringify(rest), wait: JSON.stringify(wait), resume_at: res.wait.until });
      }
      steps.push({ nodeId, label, kind: node.kind, status: res.skipped ? "skipped" : "done", at: Date.now(), output: res.skipped ? { raison: res.skipped } : res.output });
      pending.push(...nextOf(a.graph, nodeId, def.outputs ? res.handle : undefined));
      save(runId, { steps: JSON.stringify(steps), outputs: JSON.stringify(outputs), pending: JSON.stringify(pending) });
    }
    save(runId, { status: "success", wait: null, resume_at: null, finished_at: Date.now() });
  } catch (err) {
    save(runId, { status: "failed", error: err instanceof Error ? err.message : String(err), finished_at: Date.now() });
  } finally {
    running.delete(runId);
  }
}

/** Reprend une exécution en attente (délai écoulé, réponse reçue, fin d'attente ou des heures creuses). */
function resume(row: RunRow, branch: "replied" | "timeout" | null, reply?: string) {
  const wait = parse<Wait | null>(row.wait, null);
  let pending = parse<string[]>(row.pending, []);
  const steps = parse<RunStep[]>(row.steps, []);
  const outputs = parse<Record<string, unknown>>(row.outputs, {});
  if (wait?.kind === "reply" && wait.nodeId) {
    const step = [...steps].reverse().find((s) => s.nodeId === wait.nodeId && s.status === "waiting");
    if (step) {
      step.status = "done";
      step.output = branch === "replied" ? { reponse: reply ?? "" } : { reponse: "Pas de réponse dans le délai" };
    }
    outputs[wait.nodeId] = { reply: reply ?? "", replied: branch === "replied" ? "oui" : "non" };
    pending = [...((branch === "replied" ? wait.replied : wait.timeout) ?? []), ...pending];
  } else {
    const step = [...steps].reverse().find((s) => s.status === "waiting");
    if (step) step.status = "done";
  }
  const res = db
    .prepare(`UPDATE automation_runs SET status = 'running', wait = NULL, resume_at = NULL, pending = ?, steps = ?, outputs = ? WHERE id = ? AND status = 'waiting'`)
    .run(JSON.stringify(pending), JSON.stringify(steps), JSON.stringify(outputs), row.id);
  if (res.changes) void advance(row.id);
}

// ---------- Exécution d'un bloc ----------

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));

async function execute(node: GraphNode, jid: string | null, ctx: Record<string, unknown>, env: { test: boolean; data: Record<string, unknown>; automationId: number }): Promise<StepResult> {
  const def = nodeDef(node.kind)!;
  const c = node.config;
  const fill = (key: string) => fillTemplate(str(c[key]), ctx).trim();
  if (def.family === "trigger") return { output: { declencheur: def.label } };
  const chat = jid ? getChat(jid) : null;
  if (def.needsContact && !chat) throw new Error("Aucun contact pour cette étape (le déclencheur n'en fournit pas)");
  const sim = (what: Record<string, unknown>): StepResult => ({ output: { ...what, simulation: "rien n'a été envoyé ni modifié" } });

  switch (node.kind) {
    case "send_message": {
      const text = fill("text");
      if (!text) throw new Error("Message vide");
      if (chat!.dnd) return { skipped: "Contact en « Ne pas déranger »" };
      if (env.test) return sim({ text });
      const { sendAutomationText } = await import("./agent");
      await sendAutomationText(jid!, text);
      return { output: { text } };
    }
    case "ai_followup": {
      const instructions = fill("instructions");
      if (chat!.dnd) return { skipped: "Contact en « Ne pas déranger »" };
      const { aiWriteFor, sendAutomationText } = await import("./agent");
      const text = await aiWriteFor(jid!, instructions);
      if (env.test) return sim({ text });
      await sendAutomationText(jid!, text);
      return { output: { text } };
    }
    case "add_tag":
    case "remove_tag": {
      const tag = fill("tag");
      if (!tag) throw new Error("Tag vide");
      if (env.test) return sim({ tag });
      const has = chat!.tags.some((t) => t.toLowerCase() === tag.toLowerCase());
      if (node.kind === "add_tag") {
        if (has) return { skipped: "Le contact a déjà ce tag" };
        updateChat(jid!, { tags: [...chat!.tags, tag] });
        const { dealsFromTags } = await import("./deals");
        dealsFromTags(jid!, chat!.tags);
      } else {
        if (!has) return { skipped: "Le contact n'a pas ce tag" };
        updateChat(jid!, { tags: chat!.tags.filter((t) => t.toLowerCase() !== tag.toLowerCase()) });
      }
      return { output: { tag } };
    }
    case "set_ai": {
      const on = str(c.mode || "on") === "on";
      if (env.test) return sim({ ia: on ? "activée" : "en pause" });
      setAiPaused(jid!, !on);
      return { output: { ia: on ? "activée" : "en pause" } };
    }
    case "set_dnd": {
      const on = str(c.mode || "on") === "on";
      if (env.test) return sim({ neDerangerPas: on ? "oui" : "non" });
      updateChat(jid!, { dnd: on });
      return { output: { neDerangerPas: on ? "oui" : "non" } };
    }
    case "assign_agent": {
      const id = Number(c.agentId);
      const { getAgent } = await import("./kb");
      const agent = getAgent(id);
      if (!agent) throw new Error("Agent introuvable");
      if (env.test) return sim({ agent: agent.name });
      setChatAgent(jid!, id);
      return { output: { agent: agent.name } };
    }
    case "update_contact": {
      const name = fill("name");
      const email = fill("email");
      const note = fill("note");
      if (env.test) return sim({ name, email, note });
      updateChat(jid!, {
        ...(name ? { customName: name.slice(0, 80) } : {}),
        ...(email ? { email } : {}),
        ...(note ? { notes: [chat!.notes, `• ${note}`].filter(Boolean).join("\n").slice(0, 4000) } : {}),
      });
      return { output: { name, email, note } };
    }
    case "add_to_list": {
      const { getList, updateList } = await import("./contact-lists");
      const list = getList(Number(c.listId));
      if (!list) throw new Error("Liste introuvable");
      if (list.kind !== "static") throw new Error("Seules les listes manuelles peuvent recevoir des contacts");
      if (list.jids.includes(jid!)) return { skipped: "Déjà dans la liste" };
      if (env.test) return sim({ liste: list.name });
      updateList(list.id, { name: list.name, kind: "static", jids: [...list.jids, jid!] });
      return { output: { liste: list.name } };
    }
    case "create_task": {
      const title = fill("title");
      if (!title) throw new Error("Titre vide");
      const days = Number(c.dueDays);
      const input = {
        title,
        description: fill("description") || null,
        typeId: c.typeId ? Number(c.typeId) : null,
        priority: (str(c.priority) || "none") as "none",
        dueAt: days > 0 ? Date.now() + days * 86_400_000 : null,
        jid: jid ?? null,
        dealId: typeof env.data.dealId === "number" ? env.data.dealId : null,
      };
      if (env.test) return sim({ title });
      const { createTask } = await import("./tasks");
      const t = createTask(input, { source: "ia" });
      return { output: { taskId: t.id, title } };
    }
    case "create_deal": {
      const title = fill("title");
      const { createDeal } = await import("./deals");
      if (env.test) return sim({ title });
      const d = createDeal({ title, stageId: Number(c.stageId), value: c.value === "" || c.value === undefined ? undefined : Number(c.value), jid: jid ?? null, source: "Automatisation" });
      return { output: { dealId: d.id, title: d.title } };
    }
    case "move_deal": {
      const { dealsOfContact, getDeal, getStage, updateDeal } = await import("./deals");
      const deal = typeof env.data.dealId === "number" ? getDeal(env.data.dealId) : jid ? (dealsOfContact(jid)[0] ?? null) : null;
      if (!deal) throw new Error("Aucune opportunité à déplacer");
      const stage = getStage(Number(c.stageId));
      if (!stage) throw new Error("Étape introuvable");
      if (deal.stageId === stage.id) return { skipped: "Déjà à cette étape" };
      if (env.test) return sim({ opportunite: deal.title, etape: stage.name });
      updateDeal(deal.id, { stageId: stage.id });
      return { output: { opportunite: deal.title, etape: stage.name } };
    }
    case "cancel_appt": {
      const { getAppointment, upcomingFor, updateAppointment } = await import("./appointments");
      const appt = typeof env.data.appointmentId === "number" ? getAppointment(env.data.appointmentId) : jid ? (upcomingFor(jid)[0] ?? null) : null;
      if (!appt) throw new Error("Aucun rendez-vous à annuler");
      if (appt.status === "cancelled") return { skipped: "Déjà annulé" };
      if (env.test) return sim({ rendezVous: appt.id });
      updateAppointment(appt.id, { status: "cancelled" });
      return { output: { rendezVous: appt.id } };
    }
    case "email_team": {
      const to = fill("to");
      const subject = fill("subject");
      const body = fill("body");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error(`Adresse e-mail invalide : ${to || "(vide)"}`);
      if (env.test) return sim({ to, subject });
      const { emailEnabled, esc, sendEmail } = await import("./mailer");
      if (!emailEnabled()) throw new Error("L'envoi d'e-mails n'est pas configuré (SMTP)");
      const ok = await sendEmail({ to, subject, html: `<div style="font-family:sans-serif;white-space:pre-wrap">${esc(body)}</div>` });
      if (!ok) throw new Error("L'e-mail n'a pas pu être envoyé");
      return { output: { to, subject } };
    }
    case "alert_human": {
      const reason = fill("reason") || "Alerte d'une automatisation";
      if (env.test) return sim({ reason });
      const { notifyHandoff } = await import("./alerts");
      await notifyHandoff(jid!, reason);
      const { createTask, typeByName } = await import("./tasks");
      createTask({ title: `Alerte humaine : ${contactName(jid)}`, description: reason, typeId: typeByName("Alerte humaine")?.id ?? null, priority: "high", jid }, { source: "ia" });
      return { output: { reason } };
    }
    case "http": {
      const method = str(c.method || "POST").toUpperCase();
      const url = fill("url");
      if (!/^https?:\/\//i.test(url)) throw new Error("L'adresse doit commencer par http:// ou https://");
      const headers: Record<string, string> = {};
      for (const h of Array.isArray(c.headers) ? (c.headers as { key?: string; value?: string }[]) : []) {
        if (h?.key?.trim()) headers[h.key.trim()] = fillTemplate(str(h.value), ctx);
      }
      const body = ["GET", "DELETE"].includes(method) ? undefined : fill("body") || undefined;
      if (body && !Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) headers["Content-Type"] = "application/json";
      if (env.test) return sim({ method, url });
      const res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(15_000) });
      const text = (await res.text().catch(() => "")).slice(0, 5000);
      let parsed: unknown = text;
      try {
        parsed = JSON.parse(text);
      } catch {}
      if (!res.ok) throw new Error(`Réponse ${res.status} : ${text.slice(0, 200)}`);
      return { output: { status: res.status, body: parsed } };
    }
    case "log":
      return { output: { note: fill("text") } };
    case "condition": {
      const left = fill("left");
      const right = fill("right");
      const op = str(c.op || "contains");
      const l = left.toLowerCase();
      const r = right.toLowerCase();
      const tags = (chat?.tags ?? []).map((t) => t.toLowerCase());
      const ok =
        op === "contains" ? r.split(",").map((x) => x.trim()).filter(Boolean).some((x) => l.includes(x))
        : op === "not_contains" ? !r.split(",").map((x) => x.trim()).filter(Boolean).some((x) => l.includes(x))
        : op === "equals" ? l === r
        : op === "not_equals" ? l !== r
        : op === "gt" ? Number(left.replace(",", ".")) > Number(right.replace(",", "."))
        : op === "lt" ? Number(left.replace(",", ".")) < Number(right.replace(",", "."))
        : op === "empty" ? !left
        : op === "not_empty" ? !!left
        : op === "has_tag" ? tags.includes(r)
        : op === "not_tag" ? !tags.includes(r)
        : false;
      return { output: { result: ok ? "oui" : "non", valeur: left.slice(0, 200) }, handle: ok ? "yes" : "no" };
    }
    case "ai_step": {
      const prompt = fill("prompt");
      const history = c.history && jid ? (await import("./agent")).transcriptFor(jid) : "";
      const text = await generateReply(
        [
          { role: "system", content: "Tu es un assistant qui aide à automatiser le travail d'une entreprise. Réponds directement, sans introduction, en français sauf consigne contraire." },
          { role: "user", content: history ? `Conversation avec le contact :\n${history}\n\n${prompt}` : prompt },
        ],
        { maxTokens: 1500, temperature: 0.3 },
      );
      return { output: { text: text.trim() } };
    }
    case "delay": {
      const ms = durationMs(c.amount, c.unit);
      if (env.test || ms <= 0) return { output: { attente: env.test ? "ignorée en simulation" : "aucune" } };
      return { output: { jusqua: new Date(Date.now() + ms).toLocaleString("fr-FR", { timeZone: "Europe/Paris" }) }, wait: { until: Date.now() + ms, kind: "delay" } };
    }
    case "wait_reply": {
      const ms = durationMs(c.amount, c.unit) || 3_600_000;
      const graph = getAutomation(env.automationId)!.graph;
      if (env.test) return { output: { reply: "", replied: "non", simulation: "chemin « Pas de réponse » en simulation" }, handle: "timeout" };
      return { output: { jusqua: new Date(Date.now() + ms).toLocaleString("fr-FR", { timeZone: "Europe/Paris" }) }, wait: { until: Date.now() + ms, kind: "reply", replied: nextOf(graph, node.id, "replied"), timeout: nextOf(graph, node.id, "timeout") } };
    }
  }
  throw new Error(`Bloc non pris en charge : ${node.kind}`);
}

// ---------- Déclencheurs ----------

const lower = (v: unknown) => str(v).trim().toLowerCase();

/** Le déclencheur correspond-il à l'événement (canal, agent, texte, tag, étape…) ? */
function matches(node: GraphNode, e: AutoEvent): boolean {
  const c = node.config;
  const chat = e.jid ? getChat(e.jid) : null;
  if (c.channel && (e.data.channel ?? chat?.channel) !== c.channel) return false;
  switch (e.kind) {
    case "message_in": {
      const text = lower(e.data.text);
      if (c.agentId && Number(c.agentId) !== (chat?.agentId ?? (chat ? channelAgent(chat.channel)?.id : null))) return false;
      const words = lower(c.contains).split(",").map((w) => w.trim()).filter(Boolean);
      if (words.length && !words.some((w) => text.includes(w))) return false;
      if (str(c.regex).trim()) {
        try {
          if (!new RegExp(str(c.regex).trim(), "i").test(str(e.data.text))) return false;
        } catch {
          return false;
        }
      }
      return true;
    }
    case "message_out":
      return !c.sender || c.sender === e.data.sender;
    case "tag_added":
    case "tag_removed":
      return !lower(c.tag) || lower(c.tag) === lower(e.data.tag);
    case "deal_created":
    case "deal_stage":
      return !c.stageId || Number(c.stageId) === Number(e.data.stageId);
    case "appt_booked":
    case "appt_cancelled":
    case "appt_rescheduled":
      return !c.typeId || Number(c.typeId) === Number(e.data.typeId);
    case "task_created":
      return !c.typeId || Number(c.typeId) === Number(e.data.typeId);
    default:
      return true;
  }
}

function inActiveHours(s: AutomationSettings) {
  if (!s.activeHours.enabled) return true;
  const hm = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Paris" }).format(Date.now());
  const { start, end } = s.activeHours;
  return start <= end ? hm >= start && hm < end : hm >= start || hm < end;
}

/** Lance l'automatisation pour un événement, si ses réglages le permettent. */
function fire(a: Automation, triggerIds: string[], kind: string, jid: string | null, data: Record<string, unknown>) {
  if (!inActiveHours(a.settings)) return;
  if (jid && !a.settings.reentry) {
    const seen = db.prepare(`SELECT 1 FROM automation_runs WHERE automation_id = ? AND jid = ? AND test = 0 LIMIT 1`).get(a.id, jid);
    if (seen) return;
  }
  // Une seule exécution à la fois par contact (évite les doublons quand plusieurs messages arrivent d'un coup).
  if (jid && db.prepare(`SELECT 1 FROM automation_runs WHERE automation_id = ? AND jid = ? AND status = 'running' AND test = 0 LIMIT 1`).get(a.id, jid)) return;
  const label = nodeDef(kind)?.label ?? kind;
  startRun(a, label, jid, data, { startNodes: triggerIds });
}

function onEvent(e: AutoEvent) {
  const d = depth.getStore() ?? 0;
  if (d >= MAX_DEPTH) return;
  // Message du contact : reprend les « Attendre une réponse » et arrête les séquences « Arrêter à la réponse ».
  if (e.kind === "message_in" && e.jid) onContactReply(e.jid, str(e.data.text));
  if (aiPausedAll()) return;
  const enabled = db.prepare(`SELECT * FROM automations WHERE enabled = 1`).all() as Row[];
  for (const r of enabled) {
    const a = toAutomation(r);
    const triggers = a.graph.nodes.filter((n) => n.kind === e.kind && matches(n, e));
    if (triggers.length) fire(a, triggers.map((t) => t.id), e.kind, e.jid ?? null, e.data);
  }
}

function onContactReply(jid: string, text: string) {
  const rows = db.prepare(`SELECT * FROM automation_runs WHERE jid = ? AND status = 'waiting' AND test = 0`).all(jid) as RunRow[];
  for (const row of rows) {
    const wait = parse<Wait | null>(row.wait, null);
    if (wait?.kind === "reply") {
      resume(row, "replied", text);
      continue;
    }
    const a = getAutomation(row.automation_id);
    if (a?.settings.stopOnReply) save(row.id, { status: "cancelled", error: "Le contact a répondu (« Arrêter à la réponse »)", finished_at: Date.now() });
  }
}

/** Lance une exécution manuelle ou de test (bouton « Exécuter »). */
export function runManually(id: number, opts: { jid?: string | null; test: boolean; data?: Record<string, unknown> }): number {
  const a = getAutomation(id);
  if (!a) throw new Error("Automatisation introuvable");
  const problems = graphProblems(a.graph);
  if (problems.length) throw new Error(problems[0]);
  const triggers = a.graph.nodes.filter((n) => nodeDef(n.kind)?.family === "trigger");
  const jid = opts.jid && getChat(opts.jid) ? opts.jid : null;
  const last = jid ? getMessages(jid, 10).filter((m) => m.sender === "contact").at(-1) : null;
  const data = { channel: jid ? getChat(jid)?.channel : undefined, text: last?.text ?? "", message: { text: last?.text ?? "", sender: "contact" }, ...(opts.data ?? {}) };
  return startRun(a, opts.test ? "Test (simulation)" : "Manuel", jid, data, { test: opts.test, startNodes: [triggers[0].id] });
}

/** Rejoue une exécution avec les mêmes données de départ. */
export function replayRun(runId: number, test: boolean): number {
  const r = getRun(runId);
  if (!r) throw new Error("Exécution introuvable");
  return runManually(r.automationId, { jid: r.jid, test, data: r.data });
}

/** Webhook : un autre outil appelle l'adresse secrète de l'automatisation. */
export function fireWebhook(key: string, body: unknown): number | null {
  const a = automationByWebhook(key);
  if (!a || !a.enabled) return null;
  const nodes = a.graph.nodes.filter((n) => n.kind === "webhook");
  if (!nodes.length) return null;
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  // Contact retrouvé par son téléphone ou son e-mail, si les données en contiennent un.
  const phone = str(b.phone ?? b.telephone ?? b.tel).replace(/\D/g, "");
  const email = lower(b.email);
  let jid: string | null = null;
  if (phone.length >= 8) jid = (db.prepare(`SELECT jid FROM chats WHERE phone = ? ORDER BY last_at DESC LIMIT 1`).get(phone) as { jid: string } | undefined)?.jid ?? null;
  if (!jid && email) jid = (db.prepare(`SELECT jid FROM chats WHERE lower(email) = ? ORDER BY last_at DESC LIMIT 1`).get(email) as { jid: string } | undefined)?.jid ?? null;
  return startRun(a, "Webhook", jid, { body: b, ...b }, { startNodes: nodes.map((n) => n.id) });
}

// ---------- Planificateur ----------

const hmParis = (t = Date.now()) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Paris" }).format(t);
const dayParis = (t = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
const weekdayParis = (t = Date.now()) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "Europe/Paris" }).format(t));

/** Note qu'un déclenchement a eu lieu (une seule fois par clé). Renvoie false s'il avait déjà eu lieu. */
function once(automationId: number, key: string) {
  return db.prepare(`INSERT OR IGNORE INTO automation_fired (automation_id, key, at) VALUES (?, ?, ?)`).run(automationId, key, Date.now()).changes > 0;
}

async function tick() {
  const now = Date.now();
  // 1) Exécutions en attente arrivées à échéance.
  const due = db.prepare(`SELECT * FROM automation_runs WHERE status = 'waiting' AND resume_at IS NOT NULL AND resume_at <= ? LIMIT 50`).all(now) as RunRow[];
  for (const row of due) resume(row, parse<Wait | null>(row.wait, null)?.kind === "reply" ? "timeout" : null);

  if (aiPausedAll()) return;
  const autos = (db.prepare(`SELECT * FROM automations WHERE enabled = 1`).all() as Row[]).map(toAutomation);
  for (const a of autos) {
    // 2) Planifié : chaque jour / certains jours à heure fixe, ou toutes les X heures.
    for (const n of a.graph.nodes.filter((x) => x.kind === "schedule")) {
      const c = n.config;
      const mode = str(c.mode || "daily");
      if (mode === "interval") {
        const every = Math.max(1, Number(c.hours) || 1) * 3_600_000;
        if (once(a.id, `sched:${n.id}:${Math.floor(now / every)}`)) fire(a, [n.id], "schedule", null, { date: dayParis() });
        continue;
      }
      const time = /^\d{2}:\d{2}$/.test(str(c.time)) ? str(c.time) : "09:00";
      if (mode === "weekly" && !(Array.isArray(c.days) ? c.days.map(Number) : []).includes(weekdayParis())) continue;
      const hm = hmParis();
      // Fenêtre de 15 minutes après l'heure prévue (le serveur a pu redémarrer pile à ce moment).
      const [h, m] = time.split(":").map(Number);
      const [nh, nm] = hm.split(":").map(Number);
      const diff = nh * 60 + nm - (h * 60 + m);
      if (diff >= 0 && diff < 15 && once(a.id, `sched:${n.id}:${dayParis()}`)) fire(a, [n.id], "schedule", null, { date: dayParis() });
    }
    // 3) Avant un rendez-vous (rappels).
    const befores = a.graph.nodes.filter((x) => x.kind === "appt_before");
    if (befores.length) {
      const { listAppointments, whenLabel } = await import("./appointments");
      const upcoming = listAppointments({ from: now, to: now + 31 * 86_400_000 }).filter((x) => x.status === "confirmed");
      for (const n of befores) {
        const offset = durationMs(n.config.amount || 1, n.config.unit || "hours");
        for (const appt of upcoming) {
          if (n.config.typeId && Number(n.config.typeId) !== appt.typeId) continue;
          const at = appt.startAt - offset;
          if (now < at || appt.createdAt > at) continue; // pas encore l'heure, ou réservé trop tard pour ce rappel
          if (once(a.id, `before:${n.id}:${appt.id}:${appt.startAt}`)) {
            fire(a, [n.id], "appt_before", appt.jid, { appointmentId: appt.id, typeId: appt.typeId, appointment: { when: whenLabel(appt.startAt), type: appt.typeName, name: appt.name } });
          }
        }
      }
    }
  }
  // Ménage : déclenchements de plus de 60 jours, historique de plus de 90 jours.
  db.prepare(`DELETE FROM automation_fired WHERE at < ?`).run(now - 60 * 86_400_000);
  db.prepare(`DELETE FROM automation_runs WHERE finished_at IS NOT NULL AND finished_at < ?`).run(now - 90 * 86_400_000);
}

const gs = globalThis as unknown as { __autoTimer?: NodeJS.Timeout };

export function startAutomationEngine() {
  onAutoEvent(onEvent);
  if (gs.__autoTimer) return;
  // Exécutions coupées par un redémarrage en plein travail : on ne sait pas où elles en étaient, on les arrête.
  db.prepare(`UPDATE automation_runs SET status = 'failed', error = 'Interrompue par un redémarrage du serveur', finished_at = ? WHERE status = 'running'`).run(Date.now());
  gs.__autoTimer = setInterval(() => void tick().catch((e) => console.error("[automatisations]", e)), 30_000);
}

export { emitAuto };

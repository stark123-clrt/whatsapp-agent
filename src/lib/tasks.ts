import "server-only";

import { db } from "./db";
import { emitAuto } from "./automation-bus";

/**
 * Tâches CRM : tableau Kanban avec étapes et types modifiables, priorités, échéances, liens
 * (contact, opportunité, responsable), tags, notes et tâches privées.
 * Les tâches créées depuis une discussion ou par l'agent IA (« [[TACHE: …]] », passage à un humain,
 * promesse non tenue) arrivent ici aussi. Une ancienne tâche (texte + case « fait ») reste valable.
 */

db.exec(`
  CREATE TABLE IF NOT EXISTS task_stages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#71717a',
    kind TEXT NOT NULL DEFAULT 'open',
    position INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS task_types (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#71717a',
    position INTEGER NOT NULL DEFAULT 0
  );
`);
{
  const cols = new Set((db.prepare(`PRAGMA table_info(tasks)`).all() as { name: string }[]).map((c) => c.name));
  const add: [string, string][] = [
    ["description", "TEXT"],
    ["type_id", "INTEGER"],
    ["priority", "TEXT NOT NULL DEFAULT 'none'"],
    ["stage_id", "INTEGER"],
    ["due_at", "INTEGER"],
    ["assignee_id", "INTEGER"],
    ["deal_id", "INTEGER"],
    ["tags", "TEXT NOT NULL DEFAULT '[]'"],
    ["notes", "TEXT"],
    ["private_user", "INTEGER"],
    ["source", "TEXT NOT NULL DEFAULT 'manual'"],
    ["created_by", "INTEGER"],
    ["updated_at", "INTEGER"],
    ["done_at", "INTEGER"],
    ["position", "REAL"],
  ];
  for (const [name, def] of add) if (!cols.has(name)) db.exec(`ALTER TABLE tasks ADD COLUMN ${name} ${def}`);
  // Étapes et types par défaut (une seule fois).
  if (!(db.prepare(`SELECT COUNT(*) AS n FROM task_stages`).get() as { n: number }).n) {
    const s = db.prepare(`INSERT INTO task_stages (name, color, kind, position) VALUES (?, ?, ?, ?)`);
    [
      ["À faire", "#2a6cdc", "open"],
      ["En cours", "#f59e0b", "open"],
      ["En attente", "#8b5cf6", "open"],
      ["Terminé", "#16a34a", "done"],
    ].forEach(([n, c, k], i) => s.run(n, c, k, i));
  }
  if (!(db.prepare(`SELECT COUNT(*) AS n FROM task_types`).get() as { n: number }).n) {
    const t = db.prepare(`INSERT INTO task_types (name, color, position) VALUES (?, ?, ?)`);
    [
      ["À faire", "#71717a"],
      ["Appel", "#2a6cdc"],
      ["E-mail", "#0ea5e9"],
      ["Relance", "#f59e0b"],
      ["Mise à jour FAQ", "#14b8a6"],
      ["Alerte humaine", "#ef4444"],
      ["Retour client", "#8b5cf6"],
      ["Bug", "#e11d48"],
      ["Idée", "#22c55e"],
    ].forEach(([n, c], i) => t.run(n, c, i));
  }
}

export type Priority = "none" | "low" | "medium" | "high" | "urgent";
export const PRIORITIES: Record<Priority, string> = { none: "Aucune", low: "Basse", medium: "Moyenne", high: "Haute", urgent: "Urgente" };

export type TaskStage = { id: number; name: string; color: string; kind: "open" | "done"; position: number };
export type TaskType = { id: number; name: string; color: string; position: number };

export type FullTask = {
  id: number;
  title: string;
  description: string | null;
  typeId: number | null;
  priority: Priority;
  stageId: number; // étape effective (les anciennes tâches sans étape vont dans la première)
  done: boolean;
  dueAt: number | null;
  jid: string | null;
  contactName: string | null;
  channel: string | null;
  assigneeId: number | null;
  dealId: number | null;
  dealTitle: string | null;
  tags: string[];
  notes: string | null;
  private: boolean;
  source: "manual" | "agent" | "ia";
  createdAt: number;
  updatedAt: number;
  doneAt: number | null;
};

export function listStages(): TaskStage[] {
  return db.prepare(`SELECT * FROM task_stages ORDER BY position, id`).all() as TaskStage[];
}
export function listTypes(): TaskType[] {
  return db.prepare(`SELECT * FROM task_types ORDER BY position, id`).all() as TaskType[];
}

const firstOpen = (stages: TaskStage[]) => stages.find((s) => s.kind === "open") ?? stages[0];
const firstDone = (stages: TaskStage[]) => stages.find((s) => s.kind === "done") ?? stages.at(-1)!;
export const typeByName = (name: string) => listTypes().find((t) => t.name.toLowerCase() === name.toLowerCase()) ?? null;

type Row = {
  id: number;
  jid: string;
  text: string;
  done: number;
  created_at: number;
  description: string | null;
  type_id: number | null;
  priority: Priority;
  stage_id: number | null;
  due_at: number | null;
  assignee_id: number | null;
  deal_id: number | null;
  tags: string;
  notes: string | null;
  private_user: number | null;
  source: FullTask["source"];
  updated_at: number | null;
  done_at: number | null;
  contact_name: string | null;
  channel: string | null;
  deal_title: string | null;
};

function toTask(r: Row, stages: TaskStage[]): FullTask {
  const doneStage = firstDone(stages);
  const stage = stages.find((s) => s.id === r.stage_id);
  // Une tâche cochée « faite » ailleurs (panneau de discussion) est dans l'étape terminée.
  const stageId = r.done ? (stage?.kind === "done" ? stage.id : doneStage.id) : stage && stage.kind !== "done" ? stage.id : firstOpen(stages).id;
  let tags: string[] = [];
  try {
    tags = JSON.parse(r.tags || "[]");
  } catch {
    tags = [];
  }
  return {
    id: r.id,
    title: r.text,
    description: r.description,
    typeId: r.type_id,
    priority: r.priority ?? "none",
    stageId,
    done: Boolean(r.done),
    dueAt: r.due_at,
    jid: r.jid || null,
    contactName: r.contact_name,
    channel: r.channel,
    assigneeId: r.assignee_id,
    dealId: r.deal_id,
    dealTitle: r.deal_title,
    tags,
    notes: r.notes,
    private: Boolean(r.private_user),
    source: r.source ?? "manual",
    createdAt: r.created_at,
    updatedAt: r.updated_at ?? r.created_at,
    doneAt: r.done_at,
  };
}

const SELECT = `
  SELECT t.*, COALESCE(c.custom_name, c.name, CASE WHEN c.phone IS NOT NULL THEN '+' || c.phone END) AS contact_name, c.channel,
         d.title AS deal_title
  FROM tasks t
  LEFT JOIN chats c ON c.jid = t.jid AND t.jid != ''
  LEFT JOIN deals d ON d.id = t.deal_id`;

/** Tâches visibles par ce compte (ses tâches privées + toutes les tâches non privées). */
export function listTasks(userId: number | null): FullTask[] {
  const stages = listStages();
  let rows: Row[];
  try {
    rows = db.prepare(`${SELECT} WHERE t.private_user IS NULL OR t.private_user = ? ORDER BY COALESCE(t.position, t.id) DESC`).all(userId ?? -1) as Row[];
  } catch {
    // Opportunités jamais utilisées (pas de table deals) : sans le titre de l'opportunité.
    rows = db
      .prepare(`${SELECT.replace("LEFT JOIN deals d ON d.id = t.deal_id", "").replace("d.title AS deal_title", "NULL AS deal_title")} WHERE t.private_user IS NULL OR t.private_user = ? ORDER BY COALESCE(t.position, t.id) DESC`)
      .all(userId ?? -1) as Row[];
  }
  return rows.map((r) => toTask(r, stages));
}

export function getTask(id: number): FullTask | null {
  return listTasksBy(`t.id = ?`, id)[0] ?? null;
}
function listTasksBy(where: string, ...args: (string | number)[]) {
  const stages = listStages();
  try {
    return (db.prepare(`${SELECT} WHERE ${where}`).all(...args) as Row[]).map((r) => toTask(r, stages));
  } catch {
    return [];
  }
}

export type TaskInput = {
  title?: string;
  description?: string | null;
  typeId?: number | null;
  priority?: Priority;
  stageId?: number;
  dueAt?: number | null;
  jid?: string | null;
  assigneeId?: number | null;
  dealId?: number | null;
  tags?: string[];
  notes?: string | null;
  private?: boolean;
};

const cleanTags = (t: unknown) => (Array.isArray(t) ? [...new Set(t.map((x) => String(x).trim()).filter(Boolean))].slice(0, 20) : []);
const prio = (p: unknown): Priority => (["none", "low", "medium", "high", "urgent"].includes(String(p)) ? (p as Priority) : "none");

export function createTask(input: TaskInput & { title: string }, opts: { source?: FullTask["source"]; userId?: number | null } = {}): FullTask {
  const title = input.title.trim().slice(0, 300);
  if (!title) throw new Error("Donne un titre à la tâche.");
  const stages = listStages();
  const stage = stages.find((s) => s.id === input.stageId) ?? firstOpen(stages);
  const now = Date.now();
  const r = db
    .prepare(
      `INSERT INTO tasks (jid, text, done, created_at, description, type_id, priority, stage_id, due_at, assignee_id, deal_id, tags, notes, private_user, source, created_by, updated_at, done_at, position)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.jid ?? "",
      title,
      stage.kind === "done" ? 1 : 0,
      now,
      input.description?.slice(0, 4000) ?? null,
      input.typeId ?? null,
      prio(input.priority),
      stage.id,
      input.dueAt ?? null,
      input.assigneeId ?? null,
      input.dealId ?? null,
      JSON.stringify(cleanTags(input.tags)),
      input.notes?.slice(0, 4000) ?? null,
      input.private && opts.userId ? opts.userId : null,
      opts.source ?? "manual",
      opts.userId ?? null,
      now,
      stage.kind === "done" ? now : null,
      now,
    );
  const task = getTask(Number(r.lastInsertRowid))!;
  emitAuto("task_created", task.jid, { taskId: task.id, typeId: task.typeId, task: { title: task.title, priority: PRIORITIES[task.priority] } });
  return task;
}

export function updateTaskFull(id: number, input: TaskInput, userId: number | null): FullTask {
  const cur = getTask(id);
  if (!cur) throw new Error("Tâche introuvable.");
  const stages = listStages();
  const sets: string[] = [];
  const vals: (string | number | null)[] = [];
  const set = (col: string, v: string | number | null) => {
    sets.push(`${col} = ?`);
    vals.push(v);
  };
  if (input.title !== undefined) {
    const t = input.title.trim().slice(0, 300);
    if (!t) throw new Error("Le titre ne peut pas être vide.");
    set("text", t);
  }
  if (input.description !== undefined) set("description", input.description?.slice(0, 4000) || null);
  if (input.typeId !== undefined) set("type_id", input.typeId);
  if (input.priority !== undefined) set("priority", prio(input.priority));
  if (input.dueAt !== undefined) set("due_at", input.dueAt);
  if (input.jid !== undefined) set("jid", input.jid ?? "");
  if (input.assigneeId !== undefined) set("assignee_id", input.assigneeId);
  if (input.dealId !== undefined) set("deal_id", input.dealId);
  if (input.tags !== undefined) set("tags", JSON.stringify(cleanTags(input.tags)));
  if (input.notes !== undefined) set("notes", input.notes?.slice(0, 4000) || null);
  if (input.private !== undefined) set("private_user", input.private && userId ? userId : null);
  if (input.stageId !== undefined) {
    const stage = stages.find((s) => s.id === input.stageId);
    if (stage) {
      set("stage_id", stage.id);
      set("done", stage.kind === "done" ? 1 : 0);
      set("done_at", stage.kind === "done" ? (cur.doneAt ?? Date.now()) : null);
    }
  }
  set("updated_at", Date.now());
  db.prepare(`UPDATE tasks SET ${sets.join(", ")} WHERE id = ?`).run(...vals, id);
  const fresh = getTask(id)!;
  if (fresh.done && !cur.done) emitAuto("task_done", fresh.jid, { taskId: fresh.id, typeId: fresh.typeId, task: { title: fresh.title } });
  return fresh;
}

export function removeTask(id: number) {
  db.prepare(`DELETE FROM tasks WHERE id = ?`).run(id);
}

// ---------- Étapes et types (listes modifiables) ----------

type ListItem = { id?: number; name: string; color?: string; kind?: "open" | "done" };

/** Remplace la liste des étapes : les tâches d'une étape supprimée vont dans la première étape ouverte. */
export function saveStages(items: ListItem[]): TaskStage[] {
  const clean = items.map((s) => ({ ...s, name: s.name.trim().slice(0, 40) })).filter((s) => s.name);
  if (!clean.some((s) => s.kind !== "done")) throw new Error("Il faut au moins une étape ouverte.");
  if (!clean.some((s) => s.kind === "done")) throw new Error("Il faut au moins une étape « terminée ».");
  const keep = new Set(clean.map((s) => s.id).filter(Boolean));
  const old = listStages();
  clean.forEach((s, i) => {
    const color = /^#[0-9a-f]{6}$/i.test(s.color ?? "") ? s.color! : "#71717a";
    if (s.id && old.some((o) => o.id === s.id)) db.prepare(`UPDATE task_stages SET name = ?, color = ?, kind = ?, position = ? WHERE id = ?`).run(s.name, color, s.kind === "done" ? "done" : "open", i, s.id);
    else db.prepare(`INSERT INTO task_stages (name, color, kind, position) VALUES (?, ?, ?, ?)`).run(s.name, color, s.kind === "done" ? "done" : "open", i);
  });
  for (const o of old) if (!keep.has(o.id)) db.prepare(`DELETE FROM task_stages WHERE id = ?`).run(o.id);
  const stages = listStages();
  db.prepare(`UPDATE tasks SET stage_id = ? WHERE stage_id IS NOT NULL AND stage_id NOT IN (${stages.map((s) => s.id).join(",")})`).run(firstOpen(stages).id);
  return stages;
}

/** Remplace la liste des types : les tâches d'un type supprimé n'ont plus de type. */
export function saveTypes(items: ListItem[]): TaskType[] {
  const clean = items.map((s) => ({ ...s, name: s.name.trim().slice(0, 40) })).filter((s) => s.name);
  const keep = new Set(clean.map((s) => s.id).filter(Boolean));
  const old = listTypes();
  clean.forEach((s, i) => {
    const color = /^#[0-9a-f]{6}$/i.test(s.color ?? "") ? s.color! : "#71717a";
    if (s.id && old.some((o) => o.id === s.id)) db.prepare(`UPDATE task_types SET name = ?, color = ?, position = ? WHERE id = ?`).run(s.name, color, i, s.id);
    else db.prepare(`INSERT INTO task_types (name, color, position) VALUES (?, ?, ?)`).run(s.name, color, i);
  });
  for (const o of old) if (!keep.has(o.id)) {
    db.prepare(`DELETE FROM task_types WHERE id = ?`).run(o.id);
    db.prepare(`UPDATE tasks SET type_id = NULL WHERE type_id = ?`).run(o.id);
  }
  return listTypes();
}

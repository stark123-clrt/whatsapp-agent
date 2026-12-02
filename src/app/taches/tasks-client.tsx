"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "../icons";

type Priority = "none" | "low" | "medium" | "high" | "urgent";
type Stage = { id: number; name: string; color: string; kind: "open" | "done"; position: number };
type TType = { id: number; name: string; color: string };
type Task = {
  id: number;
  title: string;
  description: string | null;
  typeId: number | null;
  priority: Priority;
  stageId: number;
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
};
type Data = {
  me: { id: number; name: string } | null;
  tasks: Task[];
  stages: Stage[];
  types: TType[];
  users: { id: number; name: string; avatar: string | null }[];
  contacts: { jid: string; name: string; channel: string }[];
  deals: { id: number; title: string }[];
};

const PRIORITY: Record<Priority, { label: string; cls: string }> = {
  none: { label: "Aucune", cls: "bg-zinc-100 text-zinc-500" },
  low: { label: "Basse", cls: "bg-zinc-100 text-zinc-600" },
  medium: { label: "Moyenne", cls: "bg-amber-50 text-amber-700" },
  high: { label: "Haute", cls: "bg-orange-50 text-orange-700" },
  urgent: { label: "Urgente", cls: "bg-red-50 text-red-700" },
};
const SEGMENTS = [
  { id: "open", label: "Ouvertes" },
  { id: "mine", label: "Mes tâches" },
  { id: "late", label: "En retard" },
  { id: "today", label: "Aujourd'hui" },
  { id: "week", label: "Cette semaine" },
  { id: "high", label: "Haute priorité" },
  { id: "done", label: "Terminées" },
  { id: "all", label: "Toutes" },
] as const;
type Segment = (typeof SEGMENTS)[number]["id"];

const DAY = 86_400_000;
const startOfDay = (ts: number) => {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const fmtDue = (ts: number) => new Date(ts).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const toLocalInput = (ts: number | null) => (ts ? new Date(ts - new Date(ts).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "");

function matches(t: Task, seg: Segment, now: number, meId: number | null) {
  const today = startOfDay(now);
  switch (seg) {
    case "all":
      return true;
    case "done":
      return t.done;
    case "open":
      return !t.done;
    case "mine":
      return !t.done && meId !== null && (t.assigneeId === meId || t.private);
    case "late":
      return !t.done && t.dueAt !== null && t.dueAt < now;
    case "today":
      return !t.done && t.dueAt !== null && t.dueAt >= today && t.dueAt < today + DAY;
    case "week":
      return !t.done && t.dueAt !== null && t.dueAt >= today && t.dueAt < today + 7 * DAY;
    case "high":
      return !t.done && (t.priority === "high" || t.priority === "urgent");
  }
}

export function TasksClient() {
  const [data, setData] = useState<Data | null>(null);
  const [now, setNow] = useState(0);
  const [seg, setSeg] = useState<Segment>("open");
  const [view, setView] = useState<"kanban" | "list" | "calendar">("kanban");
  const [q, setQ] = useState("");
  const [typeFilter, setTypeFilter] = useState<number | 0>(0);
  const [edit, setEdit] = useState<Partial<Task> | null>(null);
  const [listEditor, setListEditor] = useState<"stages" | "types" | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/tasks", { cache: "no-store" }).catch(() => null);
    if (r?.ok) {
      setData(await r.json());
      setNow(Date.now());
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(load, 0);
    const iv = setInterval(load, 30_000);
    return () => {
      clearTimeout(t);
      clearInterval(iv);
    };
  }, [load]);

  const tasks = useMemo(() => {
    if (!data) return [];
    const s = q.trim().toLowerCase();
    return data.tasks.filter(
      (t) =>
        (view === "kanban" && seg === "open" ? true : matches(t, seg, now, data.me?.id ?? null)) &&
        (!typeFilter || t.typeId === typeFilter) &&
        (!s || `${t.title} ${t.description ?? ""} ${t.contactName ?? ""} ${t.tags.join(" ")}`.toLowerCase().includes(s)),
    );
  }, [data, seg, q, typeFilter, now, view]);

  async function move(task: Task, stageId: number) {
    if (task.stageId === stageId) return;
    setData((d) => (d ? { ...d, tasks: d.tasks.map((t) => (t.id === task.id ? { ...t, stageId } : t)) } : d));
    await fetch(`/api/tasks/${task.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stageId }) });
    void load();
  }

  if (!data) return <main className="min-h-full px-8 py-7" />;
  const typeOf = (id: number | null) => data.types.find((t) => t.id === id) ?? null;
  const userOf = (id: number | null) => data.users.find((u) => u.id === id) ?? null;
  const openCount = data.tasks.filter((t) => !t.done).length;
  const count = (s: Segment) => data.tasks.filter((t) => matches(t, s, now, data.me?.id ?? null)).length;

  const Card = ({ t }: { t: Task }) => {
    const type = typeOf(t.typeId);
    const late = !t.done && t.dueAt !== null && t.dueAt < now;
    return (
      <button
        draggable
        onDragStart={() => setDragId(t.id)}
        onDragEnd={() => setDragId(null)}
        onClick={() => setEdit(t)}
        className={`w-full rounded-xl border bg-white p-3 text-left shadow-sm transition hover:border-blue-300 ${dragId === t.id ? "opacity-50" : ""} ${t.source === "ia" ? "border-red-200" : "border-zinc-200"}`}
      >
        <div className="flex items-start gap-2">
          <p className={`flex-1 text-sm font-medium ${t.done ? "text-zinc-400 line-through" : "text-zinc-900"}`}>{t.title}</p>
          {t.private && <Icon name="lock" size={13} className="mt-0.5 shrink-0 text-zinc-400" />}
        </div>
        {t.description && <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-zinc-500">{t.description}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          {type && (
            <span className="rounded-md px-1.5 py-0.5 font-medium" style={{ background: `${type.color}1a`, color: type.color }}>
              {type.name}
            </span>
          )}
          {t.source === "ia" && <span className="rounded-md bg-red-50 px-1.5 py-0.5 font-semibold text-red-700">IA</span>}
          {t.priority !== "none" && <span className={`rounded-md px-1.5 py-0.5 font-medium ${PRIORITY[t.priority].cls}`}>{PRIORITY[t.priority].label}</span>}
          {t.dueAt && (
            <span className={`flex items-center gap-1 ${late ? "font-semibold text-red-600" : "text-zinc-500"}`}>
              <Icon name="clock" size={11} />
              {fmtDue(t.dueAt)}
            </span>
          )}
        </div>
        {(t.contactName || t.assigneeId) && (
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-zinc-200 pt-2 text-[11px] text-zinc-500">
            <span className="truncate">{t.contactName ? `Contact : ${t.contactName}` : ""}</span>
            {userOf(t.assigneeId) && <span className="shrink-0 rounded-full bg-blue-50 px-1.5 py-0.5 font-medium text-blue-700">{userOf(t.assigneeId)!.name.split(" ")[0]}</span>}
          </div>
        )}
      </button>
    );
  };

  return (
    <main className="min-h-full px-8 py-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Tâches</h1>
          <p className="mt-1 text-zinc-500">
            {openCount} tâche{openCount > 1 ? "s" : ""} ouverte{openCount > 1 ? "s" : ""} · l&apos;IA en crée quand l&apos;agent promet ce qu&apos;il ne peut pas faire seul.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setListEditor("stages")} className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm font-medium hover:bg-zinc-50">
            Étapes
          </button>
          <button onClick={() => setListEditor("types")} className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm font-medium hover:bg-zinc-50">
            Types
          </button>
          <button onClick={() => setEdit({ stageId: data.stages.find((s) => s.kind === "open")?.id })} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
            <Icon name="plus" size={16} className="mr-1 inline-block align-[-3px]" />
            Nouvelle tâche
          </button>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-1.5">
        {SEGMENTS.map((s) => (
          <button
            key={s.id}
            onClick={() => setSeg(s.id)}
            className={`rounded-xl border px-3 py-1.5 text-sm font-medium ${seg === s.id ? "border-blue-300 bg-blue-50 text-blue-800" : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"}`}
          >
            {s.label} <span className="ml-0.5 text-xs text-zinc-400 tabular-nums">{count(s.id)}</span>
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une tâche, un contact, un tag…" className="h-10 w-72 rounded-md border border-zinc-300 bg-white px-3.5 text-sm outline-none focus:border-blue-400" />
        <select value={typeFilter} onChange={(e) => setTypeFilter(Number(e.target.value))} className="h-10 rounded-xl border border-zinc-200 bg-white px-3 text-sm">
          <option value={0}>Tous les types</option>
          {data.types.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <div className="ml-auto flex rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 text-sm">
          {(
            [
              ["kanban", "Kanban"],
              ["list", "Liste"],
              ["calendar", "Calendrier"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} onClick={() => setView(k)} className={`rounded-lg px-3 py-1 font-medium ${view === k ? "bg-white shadow-sm" : "text-zinc-500"}`}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {view === "kanban" && seg !== "open" && <p className="mt-2 text-xs text-zinc-500">Le Kanban montre les tâches du filtre « {SEGMENTS.find((s) => s.id === seg)?.label} ».</p>}

      {view === "kanban" && (
        <div className="mt-5 flex gap-4 overflow-x-auto pb-4">
          {data.stages.map((s) => {
            const col = tasks.filter((t) => t.stageId === s.id);
            return (
              <div
                key={s.id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  const t = data.tasks.find((x) => x.id === dragId);
                  if (t) void move(t, s.id);
                }}
                className="flex w-72 shrink-0 flex-col rounded-2xl border border-zinc-200 bg-zinc-50/80 p-3"
              >
                <div className="mb-3 flex items-center gap-2 px-1">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
                  <p className="text-sm font-semibold tracking-wide text-zinc-700 uppercase">{s.name}</p>
                  <span className="text-xs text-zinc-400">{col.length}</span>
                </div>
                <div className="flex min-h-24 flex-col gap-2">
                  {col.map((t) => (
                    <Card key={t.id} t={t} />
                  ))}
                  {!col.length && <p className="rounded-xl border border-dashed border-zinc-300 px-3 py-6 text-center text-xs text-zinc-400">Fais glisser une tâche ici ou ajoute-en une.</p>}
                </div>
                <button onClick={() => setEdit({ stageId: s.id })} className="mt-2 rounded-lg px-2 py-1.5 text-left text-sm text-zinc-500 hover:bg-white hover:text-zinc-800">
                  <Icon name="plus" size={14} className="mr-1 inline-block align-[-2px]" />
                  Ajouter une tâche
                </button>
              </div>
            );
          })}
        </div>
      )}

      {view === "list" && (
        <div className="mt-5 overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-sm">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead className="border-b border-zinc-200 text-xs font-semibold tracking-wide text-zinc-500">
              <tr>
                <th className="px-5 py-3">TÂCHE</th>
                <th className="px-3 py-3">TYPE</th>
                <th className="px-3 py-3">PRIORITÉ</th>
                <th className="px-3 py-3">ÉTAPE</th>
                <th className="px-3 py-3">ÉCHÉANCE</th>
                <th className="px-3 py-3">CONTACT</th>
                <th className="px-3 py-3">RESPONSABLE</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((t) => {
                const type = typeOf(t.typeId);
                const stage = data.stages.find((s) => s.id === t.stageId);
                return (
                  <tr key={t.id} onClick={() => setEdit(t)} className="cursor-pointer border-t border-zinc-200 hover:bg-zinc-50">
                    <td className="px-5 py-3">
                      <p className={`font-medium ${t.done ? "text-zinc-400 line-through" : ""}`}>
                        {t.title} {t.source === "ia" && <span className="ml-1 rounded bg-red-50 px-1 text-[10px] font-semibold text-red-700">IA</span>}
                      </p>
                    </td>
                    <td className="px-3 py-3">{type ? <span style={{ color: type.color }}>{type.name}</span> : "—"}</td>
                    <td className="px-3 py-3">
                      <span className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${PRIORITY[t.priority].cls}`}>{PRIORITY[t.priority].label}</span>
                    </td>
                    <td className="px-3 py-3">{stage?.name}</td>
                    <td className={`px-3 py-3 ${!t.done && t.dueAt && t.dueAt < now ? "font-semibold text-red-600" : "text-zinc-500"}`}>{t.dueAt ? fmtDue(t.dueAt) : "—"}</td>
                    <td className="px-3 py-3 text-zinc-600">{t.contactName ?? "—"}</td>
                    <td className="px-3 py-3 text-zinc-600">{userOf(t.assigneeId)?.name ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!tasks.length && <p className="px-6 py-12 text-center text-sm text-zinc-500">Aucune tâche dans ce filtre.</p>}
        </div>
      )}

      {view === "calendar" && <Calendar tasks={tasks} now={now} onOpen={(t) => setEdit(t)} />}

      {edit && <TaskModal data={data} task={edit} onClose={() => setEdit(null)} onSaved={() => (setEdit(null), void load())} />}
      {listEditor && <ListEditor kind={listEditor} data={data} onClose={() => setListEditor(null)} onSaved={() => (setListEditor(null), void load())} />}
    </main>
  );
}

function Calendar({ tasks, now, onOpen }: { tasks: Task[]; now: number; onOpen: (t: Task) => void }) {
  const [month, setMonth] = useState(() => {
    const d = new Date(now || 0);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const first = new Date(month.y, month.m, 1);
  const offset = (first.getDay() + 6) % 7;
  const cells = Array.from({ length: 42 }, (_, i) => new Date(month.y, month.m, 1 - offset + i));
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const byDay = new Map<string, Task[]>();
  for (const t of tasks) {
    if (!t.dueAt) continue;
    const k = key(new Date(t.dueAt));
    byDay.set(k, [...(byDay.get(k) ?? []), t]);
  }
  const todayKey = key(new Date(now));
  const noDate = tasks.filter((t) => !t.dueAt && !t.done).length;
  return (
    <div className="mt-5 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <button onClick={() => setMonth(month.m ? { ...month, m: month.m - 1 } : { y: month.y - 1, m: 11 })} className="rounded-lg px-3 py-1 text-zinc-500 hover:bg-zinc-100" aria-label="Mois précédent">
          ‹
        </button>
        <p className="font-semibold capitalize">{first.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}</p>
        <button onClick={() => setMonth(month.m === 11 ? { y: month.y + 1, m: 0 } : { ...month, m: month.m + 1 })} className="rounded-lg px-3 py-1 text-zinc-500 hover:bg-zinc-100" aria-label="Mois suivant">
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-zinc-200 bg-zinc-200 text-xs">
        {["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((d) => (
          <div key={d} className="bg-zinc-50 px-2 py-1.5 font-semibold text-zinc-500">
            {d}
          </div>
        ))}
        {cells.map((d) => {
          const k = key(d);
          const list = byDay.get(k) ?? [];
          return (
            <div key={k} className={`min-h-24 bg-white p-1.5 ${d.getMonth() !== month.m ? "opacity-40" : ""}`}>
              <p className={`mb-1 text-right ${k === todayKey ? "font-bold text-blue-700" : "text-zinc-400"}`}>{d.getDate()}</p>
              {list.slice(0, 3).map((t) => (
                <button key={t.id} onClick={() => onOpen(t)} className={`mb-0.5 block w-full truncate rounded px-1 py-0.5 text-left ${t.done ? "bg-zinc-100 text-zinc-400 line-through" : t.source === "ia" ? "bg-red-50 text-red-700" : "bg-blue-50 text-blue-800"}`}>
                  {t.title}
                </button>
              ))}
              {list.length > 3 && <p className="px-1 text-zinc-400">+{list.length - 3}</p>}
            </div>
          );
        })}
      </div>
      {noDate > 0 && <p className="mt-2 text-xs text-zinc-500">{noDate} tâche{noDate > 1 ? "s" : ""} ouverte{noDate > 1 ? "s" : ""} sans échéance (visibles en Kanban et en Liste).</p>}
    </div>
  );
}

function TaskModal({ data, task, onClose, onSaved }: { data: Data; task: Partial<Task>; onClose: () => void; onSaved: () => void }) {
  const editing = Boolean(task.id);
  const [f, setF] = useState({
    title: task.title ?? "",
    description: task.description ?? "",
    typeId: (task.typeId ?? data.types[0]?.id ?? null) as number | null,
    priority: task.priority ?? ("none" as Priority),
    stageId: task.stageId ?? data.stages[0]?.id,
    due: toLocalInput(task.dueAt ?? null),
    jid: task.jid ?? "",
    assigneeId: task.assigneeId ?? null,
    dealId: task.dealId ?? null,
    tags: (task.tags ?? []).join(", "),
    notes: task.notes ?? "",
    private: task.private ?? false,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = "w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
  const label = "text-xs font-semibold tracking-wide text-zinc-500";

  async function save() {
    setBusy(true);
    setError(null);
    const body = {
      title: f.title,
      description: f.description || null,
      typeId: f.typeId,
      priority: f.priority,
      stageId: f.stageId,
      dueAt: f.due ? new Date(f.due).getTime() : null,
      jid: f.jid || null,
      assigneeId: f.assigneeId,
      dealId: f.dealId,
      tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean),
      notes: f.notes || null,
      private: f.private,
    };
    const r = await fetch(editing ? `/api/tasks/${task.id}` : "/api/tasks", { method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) return setError(d.error ?? "Enregistrement impossible.");
    onSaved();
  }

  async function remove() {
    if (!confirm("Supprimer cette tâche ?")) return;
    await fetch(`/api/tasks/${task.id}`, { method: "DELETE" });
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col rounded-lg bg-white shadow-[0_0_20px_rgba(0,0,0,0.1)]">
        <div className="flex items-start justify-between border-b border-zinc-200 p-5">
          <div>
            <p className="text-lg font-semibold">{editing ? "Modifier la tâche" : "Nouvelle tâche"}</p>
            {task.source === "ia" && <p className="text-xs text-red-600">Créée par l&apos;IA : l&apos;agent a promis quelque chose qu&apos;un humain doit faire.</p>}
          </div>
          <button onClick={onClose} aria-label="Fermer" className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100">
            ✕
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <label className="block">
            <span className={label}>
              TITRE <span className="text-red-500">*</span>
            </span>
            <input autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Rappeler Sarah pour sa commande" className={`${input} mt-1.5`} />
          </label>
          <label className="block">
            <span className={label}>DESCRIPTION</span>
            <textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={3} placeholder="Quel est le contexte ?" className={`${input} mt-1.5 resize-none`} />
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className={label}>TYPE</span>
              <select value={f.typeId ?? ""} onChange={(e) => setF({ ...f, typeId: e.target.value ? Number(e.target.value) : null })} className={`${input} mt-1.5`}>
                <option value="">Aucun</option>
                {data.types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={label}>PRIORITÉ</span>
              <select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Priority })} className={`${input} mt-1.5`}>
                {Object.entries(PRIORITY).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={label}>ÉTAPE</span>
              <select value={f.stageId} onChange={(e) => setF({ ...f, stageId: Number(e.target.value) })} className={`${input} mt-1.5`}>
                {data.stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block">
            <span className={label}>DATE D&apos;ÉCHÉANCE</span>
            <input type="datetime-local" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} className={`${input} mt-1.5`} />
          </label>
          <div className="rounded-xl border border-zinc-200 p-3">
            <p className={label}>ENREGISTREMENTS LIÉS</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              <label className="block text-xs text-zinc-600">
                Contact
                <select value={f.jid} onChange={(e) => setF({ ...f, jid: e.target.value })} className={`${input} mt-1`}>
                  <option value="">Aucun</option>
                  {data.contacts.map((c) => (
                    <option key={c.jid} value={c.jid}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs text-zinc-600">
                Responsable
                <select value={f.assigneeId ?? ""} onChange={(e) => setF({ ...f, assigneeId: e.target.value ? Number(e.target.value) : null })} className={`${input} mt-1`}>
                  <option value="">Non assigné</option>
                  {data.users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs text-zinc-600">
                Opportunité
                <select value={f.dealId ?? ""} onChange={(e) => setF({ ...f, dealId: e.target.value ? Number(e.target.value) : null })} className={`${input} mt-1`}>
                  <option value="">Aucune</option>
                  {data.deals.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {f.jid && (
              <Link href={`/?c=${encodeURIComponent(f.jid)}`} className="mt-2 inline-block text-xs font-medium text-blue-700 hover:underline">
                Ouvrir la discussion →
              </Link>
            )}
          </div>
          <label className="block">
            <span className={label}>ÉTIQUETTES</span>
            <input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="commande, urgent (séparées par des virgules)" className={`${input} mt-1.5`} />
          </label>
          <label className="block">
            <span className={label}>NOTES</span>
            <textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} rows={2} className={`${input} mt-1.5 resize-none`} />
          </label>
          <label className="flex items-start justify-between gap-4 rounded-xl border border-zinc-200 p-3 text-sm">
            <span>
              <span className="font-medium">Privée, visible uniquement par moi</span>
              <span className="mt-0.5 block text-xs text-zinc-500">Personne d&apos;autre dans l&apos;équipe ne voit cette tâche, administrateurs compris.</span>
            </span>
            <input type="checkbox" checked={f.private} onChange={(e) => setF({ ...f, private: e.target.checked })} className="mt-1 h-4 w-4 accent-blue-600" />
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-zinc-200 p-4">
          {editing ? (
            <button onClick={remove} className="rounded-xl px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50">
              Supprimer
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-md bg-[#6f6f6f] px-4 py-2 text-sm text-white hover:bg-[#5a5d61]">
              Annuler
            </button>
            <button onClick={save} disabled={busy || !f.title.trim()} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40">
              {busy ? "Enregistrement…" : editing ? "Enregistrer" : "Créer la tâche"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ListEditor({ kind, data, onClose, onSaved }: { kind: "stages" | "types"; data: Data; onClose: () => void; onSaved: () => void }) {
  type Item = { id?: number; name: string; color: string; kind?: "open" | "done" };
  const [items, setItems] = useState<Item[]>(kind === "stages" ? data.stages.map((s) => ({ ...s })) : data.types.map((t) => ({ ...t })));
  const [error, setError] = useState<string | null>(null);
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const n = [...items];
    [n[i], n[j]] = [n[j], n[i]];
    setItems(n);
  };
  async function save() {
    setError(null);
    const r = await fetch("/api/tasks/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [kind]: items }) });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) return setError(d.error ?? "Enregistrement impossible.");
    onSaved();
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-lg rounded-lg bg-white p-5 shadow-[0_0_20px_rgba(0,0,0,0.1)]">
        <p className="text-lg font-semibold">{kind === "stages" ? "Étapes du tableau" : "Types de tâches"}</p>
        <p className="mt-0.5 text-sm text-zinc-500">
          {kind === "stages" ? "Les colonnes du Kanban. Une étape « terminée » marque la tâche comme faite." : "La nature d'une tâche : un appel, un e-mail, une alerte…"}
        </p>
        <div className="mt-4 max-h-[55vh] space-y-2 overflow-y-auto">
          {items.map((it, i) => (
            <div key={it.id ?? `new-${i}`} className="flex items-center gap-2">
              <input type="color" value={it.color} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))} className="h-9 w-9 shrink-0 cursor-pointer rounded-lg border border-zinc-200" aria-label="Couleur" />
              <input value={it.name} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="flex-1 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-blue-400" />
              {kind === "stages" && (
                <select value={it.kind} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, kind: e.target.value as "open" | "done" } : x)))} className="rounded-lg border border-zinc-200 px-2 py-2 text-xs">
                  <option value="open">Ouverte</option>
                  <option value="done">Terminée</option>
                </select>
              )}
              <button onClick={() => move(i, -1)} className="rounded px-1.5 text-zinc-400 hover:text-zinc-700" aria-label="Monter">
                ↑
              </button>
              <button onClick={() => move(i, 1)} className="rounded px-1.5 text-zinc-400 hover:text-zinc-700" aria-label="Descendre">
                ↓
              </button>
              <button onClick={() => setItems(items.filter((_, j) => j !== i))} className="rounded px-1.5 text-zinc-400 hover:text-red-600" aria-label="Supprimer">
                <Icon name="trash" size={15} />
              </button>
            </div>
          ))}
        </div>
        <button onClick={() => setItems([...items, { name: "", color: "#2a6cdc", kind: "open" }])} className="mt-3 rounded-xl border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50">
          <Icon name="plus" size={14} className="mr-1 inline-block align-[-2px]" />
          Ajouter
        </button>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-md bg-[#6f6f6f] px-4 py-2 text-sm text-white hover:bg-[#5a5d61]">
            Annuler
          </button>
          <button onClick={save} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white">
            Appliquer les modifications
          </button>
        </div>
      </div>
    </div>
  );
}

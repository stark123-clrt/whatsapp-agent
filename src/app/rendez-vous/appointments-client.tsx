"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon, type IconName } from "../icons";
import { BookModal, type Contact } from "./book-modal";
import { GoogleCalendarCard } from "./google-calendar-card";
import { colorOf, EventTypeModal, MEETINGS, type EventType } from "./event-type-modal";

type Status = "confirmed" | "pending" | "cancelled" | "no_show" | "done";
type Appt = {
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
  status: Status;
  source: "ia" | "manual" | "page";
  notes: string | null;
  meetUrl: string | null;
  inGoogle: boolean;
};
type Data = { appointments: Appt[]; types: EventType[]; contacts: Contact[]; now: number };

const STATUS: Record<Status, { label: string; cls: string }> = {
  confirmed: { label: "Confirmé", cls: "bg-emerald-50 text-emerald-700" },
  pending: { label: "En attente", cls: "bg-amber-50 text-amber-800" },
  cancelled: { label: "Annulé", cls: "bg-zinc-100 text-zinc-500 line-through" },
  no_show: { label: "Absent", cls: "bg-rose-50 text-rose-700" },
  done: { label: "Terminé", cls: "bg-blue-50 text-blue-700" },
};
const SOURCE: Record<Appt["source"], string> = { ia: "Pris par l'IA", manual: "Pris par l'équipe", page: "Page de réservation" };
const PERIODS = [
  ["upcoming", "À venir"],
  ["today", "Aujourd'hui"],
  ["week", "7 prochains jours"],
  ["past", "Passés"],
  ["all", "Tout le temps"],
] as const;

const TZ = "Europe/Paris";
const dayKey = (ts: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(ts);
const hm = (ts: number) => new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(ts);
const minutesOf = (ts: number) => {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(ts).split(":").map(Number);
  return h * 60 + m;
};
const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
function shift(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const mondayOf = (day: string) => shift(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));

export function AppointmentsClient() {
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<"appointments" | "types">("appointments");
  const [view, setView] = useState<"list" | "calendar">("list");
  const [period, setPeriod] = useState<(typeof PERIODS)[number][0]>("upcoming");
  const [status, setStatus] = useState<"" | Status>("");
  const [search, setSearch] = useState("");
  const [booking, setBooking] = useState(false);
  const [moving, setMoving] = useState<Appt | null>(null);
  const [editing, setEditing] = useState<EventType | "new" | null>(null);
  const [week, setWeek] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/appointments", { cache: "no-store" }).catch(() => null);
    if (r?.ok) setData((await r.json()) as Data);
  }, []);
  useEffect(() => {
    const t = setTimeout(load, 0);
    const i = setInterval(load, 60_000);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, [load]);

  async function act(id: number, body: Record<string, unknown>, method = "PATCH") {
    setError(null);
    const r = await fetch(`/api/appointments/${id}`, { method, headers: { "Content-Type": "application/json" }, body: method === "DELETE" ? undefined : JSON.stringify(body) });
    if (!r.ok) setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Action impossible.");
    await load();
  }

  async function removeType(t: EventType) {
    if (!confirm(`Supprimer le type « ${t.name} » ?`)) return;
    setError(null);
    const r = await fetch(`/api/event-types/${t.id}`, { method: "DELETE" });
    if (!r.ok) setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Suppression impossible.");
    await load();
  }

  async function toggleType(t: EventType) {
    await fetch(`/api/event-types/${t.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: !t.active }) });
    await load();
  }

  const now = data?.now ?? 0;
  const today = now ? dayKey(now) : "";

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.appointments
      .filter((a) => {
        if (period === "upcoming" && a.endAt < now) return false;
        if (period === "today" && dayKey(a.startAt) !== today) return false;
        if (period === "week" && (a.endAt < now || a.startAt > now + 7 * 86_400_000)) return false;
        if (period === "past" && a.endAt >= now) return false;
        if (status && a.status !== status) return false;
        if (!status && period === "upcoming" && a.status === "cancelled") return false;
        return !q || a.name.toLowerCase().includes(q) || a.typeName.toLowerCase().includes(q) || (a.phone ?? "").includes(q);
      })
      .sort((a, b) => (period === "past" ? b.startAt - a.startAt : a.startAt - b.startAt));
  }, [data, period, status, search, now, today]);

  const stats = useMemo(() => {
    const live = (data?.appointments ?? []).filter((a) => a.status !== "cancelled");
    const upcoming = live.filter((a) => a.endAt >= now);
    return [
      { label: "À venir", value: upcoming.length, icon: "calendar" as IconName, cls: "bg-zinc-100 text-zinc-600" },
      { label: "7 prochains jours", value: upcoming.filter((a) => a.startAt < now + 7 * 86_400_000).length, icon: "clock" as IconName, cls: "bg-emerald-50 text-emerald-600" },
      { label: "Confirmés", value: upcoming.filter((a) => a.status === "confirmed").length, icon: "checkCircle" as IconName, cls: "bg-blue-50 text-blue-600" },
      { label: "En attente", value: upcoming.filter((a) => a.status === "pending").length, icon: "alert" as IconName, cls: "bg-amber-50 text-amber-600" },
    ];
  }, [data, now]);

  const byDay = useMemo(() => {
    const m = new Map<string, Appt[]>();
    for (const a of filtered) m.set(dayKey(a.startAt), [...(m.get(dayKey(a.startAt)) ?? []), a]);
    return [...m];
  }, [filtered]);

  return (
    <main className="min-h-full px-8 py-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Rendez-vous</h1>
          <p className="mt-1 text-zinc-500">Tes types de rendez-vous, les réservations prises par l&apos;IA, par ton équipe ou sur ta page de réservation.</p>
        </div>
        <button
          onClick={() => (tab === "types" ? setEditing("new") : setBooking(true))}
          className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Icon name="plus" size={16} className="mr-1 inline-block align-[-3px]" />
          {tab === "types" ? "Créer un type d'événement" : "Prendre rendez-vous"}
        </button>
      </div>

      <div className="mt-6 inline-flex rounded-xl border border-zinc-200 bg-white p-1">
        {(
          [
            ["appointments", "Rendez-vous", "calendar"],
            ["types", "Types d'événements", "clock"],
          ] as const
        ).map(([id, l, icon]) => (
          <button key={id} onClick={() => setTab(id)} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm ${tab === id ? "bg-blue-600 font-medium text-white" : "text-zinc-600 hover:bg-zinc-50"}`}>
            <Icon name={icon} size={16} />
            {l}
          </button>
        ))}
      </div>

      <GoogleCalendarCard onChange={load} />

      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {!data ? (
        <p className="mt-8 text-sm text-zinc-400">Chargement…</p>
      ) : tab === "types" ? (
        <TypesTab types={data.types} copied={copied} setCopied={setCopied} onEdit={setEditing} onToggle={toggleType} onDelete={removeType} />
      ) : (
        <>
          {!data.types.length && (
            <div className="mt-5 flex items-center justify-between gap-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
              <span>Commence par créer un type de rendez-vous (durée, horaires) : ton agent IA pourra ensuite proposer des créneaux libres à tes contacts.</span>
              <button onClick={() => (setTab("types"), setEditing("new"))} className="shrink-0 font-semibold underline">
                Créer un type
              </button>
            </div>
          )}

          <div className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3">
                <span className={`flex size-10 items-center justify-center rounded-xl ${s.cls}`}>
                  <Icon name={s.icon} size={18} />
                </span>
                <div>
                  <p className="text-xs font-semibold tracking-wide text-zinc-500 uppercase">{s.label}</p>
                  <p className="text-2xl font-bold tabular-nums">{s.value}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1">
              <Icon name="search" size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un contact, un événement…" className="w-full rounded-lg border border-zinc-200 bg-white py-2 pr-3 pl-9 text-sm" />
            </div>
            {view === "list" && (
              <>
                <select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)} className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm">
                  {PERIODS.map(([id, l]) => (
                    <option key={id} value={id}>
                      {l}
                    </option>
                  ))}
                </select>
                <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm">
                  <option value="">Tous les statuts</option>
                  {Object.entries(STATUS).map(([id, s]) => (
                    <option key={id} value={id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </>
            )}
            <div className="flex rounded-lg border border-zinc-200 bg-white p-0.5">
              {(
                [
                  ["list", "Liste", "list"],
                  ["calendar", "Calendrier", "calendar"],
                ] as const
              ).map(([id, l, icon]) => (
                <button key={id} onClick={() => setView(id)} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm ${view === id ? "bg-blue-600 text-white" : "text-zinc-600 hover:bg-zinc-50"}`}>
                  <Icon name={icon} size={14} />
                  {l}
                </button>
              ))}
            </div>
          </div>

          {view === "calendar" ? (
            <WeekView
              appts={data.appointments.filter((a) => a.status !== "cancelled" && (!search || a.name.toLowerCase().includes(search.toLowerCase())))}
              monday={week ?? mondayOf(today)}
              today={today}
              setMonday={setWeek}
              onMove={setMoving}
            />
          ) : !filtered.length ? (
            <div className="mt-4 rounded-2xl border border-zinc-200 bg-white px-6 py-14 text-center">
              <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                <Icon name="calendar" size={22} />
              </span>
              <p className="mt-3 font-semibold">Aucun rendez-vous trouvé</p>
              <p className="mt-1 text-sm text-zinc-500">Les rendez-vous apparaîtront ici à mesure que tes contacts réservent.</p>
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              {byDay.map(([d, list]) => (
                <section key={d}>
                  <h3 className="mb-2 text-sm font-semibold text-zinc-500 first-letter:uppercase">
                    {d === today ? "Aujourd'hui · " : ""}
                    {longDay(d)}
                  </h3>
                  <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
                    {list.map((a) => (
                      <ApptRow key={a.id} a={a} now={now} onAct={act} onMove={() => setMoving(a)} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      {booking && data && (
        <BookModal
          types={data.types}
          contacts={data.contacts}
          onClose={() => setBooking(false)}
          onDone={() => {
            setBooking(false);
            void load();
          }}
        />
      )}
      {moving && data && (
        <BookModal
          types={data.types}
          contacts={data.contacts}
          appt={moving}
          onClose={() => setMoving(null)}
          onDone={() => {
            setMoving(null);
            void load();
          }}
        />
      )}
      {editing && (
        <EventTypeModal
          initial={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </main>
  );
}

function ApptRow({ a, now, onAct, onMove }: { a: Appt; now: number; onAct: (id: number, body: Record<string, unknown>, method?: string) => void; onMove: () => void }) {
  const [menu, setMenu] = useState(false);
  const c = colorOf(a.color);
  const past = a.endAt < now;
  const items: [string, () => void][] = [
    ...(a.status === "pending" ? ([["Confirmer", () => onAct(a.id, { status: "confirmed" })]] as [string, () => void][]) : []),
    ...(!past && a.status !== "cancelled" ? ([["Déplacer", onMove]] as [string, () => void][]) : []),
    ...(past && a.status !== "done" ? ([["Marquer terminé", () => onAct(a.id, { status: "done" })]] as [string, () => void][]) : []),
    ...(past && a.status !== "no_show" ? ([["Marquer absent", () => onAct(a.id, { status: "no_show" })]] as [string, () => void][]) : []),
    ...(a.status !== "cancelled" ? ([["Annuler le rendez-vous", () => onAct(a.id, { status: "cancelled" })]] as [string, () => void][]) : []),
    ...(a.status === "cancelled" ? ([["Rétablir", () => onAct(a.id, { status: "confirmed" })]] as [string, () => void][]) : []),
    ["Supprimer", () => confirm("Supprimer définitivement ce rendez-vous ?") && onAct(a.id, {}, "DELETE")],
  ];
  return (
    <li className="flex flex-wrap items-center gap-4 px-5 py-3.5">
      <div className="w-24 shrink-0 tabular-nums">
        <p className="font-semibold">{hm(a.startAt)}</p>
        <p className="text-xs text-zinc-400">→ {hm(a.endAt)}</p>
      </div>
      <span className={`h-10 w-1 shrink-0 rounded-full ${c.dot}`} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{a.name}</p>
        <p className="truncate text-sm text-zinc-500">
          {a.typeName}
          <span className="text-zinc-400"> · {SOURCE[a.source]}</span>
          {a.notes && <span className="text-zinc-400"> · {a.notes}</span>}
          {a.inGoogle && <span className="text-zinc-400"> · dans Google Agenda</span>}
          {a.meetUrl && (
            <a href={a.meetUrl} target="_blank" rel="noreferrer" className="ml-1 font-medium text-blue-700 hover:underline">
              Lien Meet
            </a>
          )}
        </p>
      </div>
      <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${STATUS[a.status].cls}`}>{STATUS[a.status].label}</span>
      {a.jid && (
        <Link href={`/?c=${encodeURIComponent(a.jid)}`} title="Ouvrir la discussion" className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-blue-600">
          <Icon name="chat" size={16} />
        </Link>
      )}
      <div className="relative">
        <button onClick={() => setMenu((m) => !m)} aria-label="Actions" className="rounded-lg px-2 py-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
          •••
        </button>
        {menu && (
          <>
            <button className="fixed inset-0 z-10 cursor-default" aria-label="Fermer" onClick={() => setMenu(false)} />
            <div className="absolute right-0 z-20 mt-1 w-52 rounded-xl border border-zinc-200 bg-white py-1 shadow-lg">
              {items.map(([l, fn]) => (
                <button
                  key={l}
                  onClick={() => {
                    setMenu(false);
                    fn();
                  }}
                  className={`block w-full px-3 py-2 text-left text-sm hover:bg-zinc-50 ${l === "Supprimer" || l.startsWith("Annuler") ? "text-red-600" : "text-zinc-700"}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </li>
  );
}

const START_H = 7;
const END_H = 21;
const PX = 44; // hauteur d'une heure

function WeekView({ appts, monday, today, setMonday, onMove }: { appts: Appt[]; monday: string; today: string; setMonday: (d: string) => void; onMove: (a: Appt) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => shift(monday, i));
  const label = `${new Date(`${days[0]}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" })} – ${new Date(`${days[6]}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`;
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
      <div className="flex items-center gap-2 border-b border-zinc-100 px-4 py-2.5">
        <button onClick={() => setMonday(shift(monday, -7))} className="rounded-lg border border-zinc-200 px-2 py-1 text-sm hover:bg-zinc-50" aria-label="Semaine précédente">
          ‹
        </button>
        <button onClick={() => setMonday(shift(monday, 7))} className="rounded-lg border border-zinc-200 px-2 py-1 text-sm hover:bg-zinc-50" aria-label="Semaine suivante">
          ›
        </button>
        <span className="text-sm font-semibold">{label}</span>
        <button onClick={() => setMonday(shift(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7)))} className="ml-auto text-sm font-semibold text-blue-600">
          Cette semaine
        </button>
      </div>
      <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] border-b border-zinc-100 text-center text-xs">
        <span />
        {days.map((d) => (
          <span key={d} className={`py-2 ${d === today ? "font-bold text-blue-600" : "text-zinc-500"}`}>
            {new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", timeZone: "UTC" })}
          </span>
        ))}
      </div>
      <div className="relative grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] overflow-y-auto" style={{ height: Math.min(560, (END_H - START_H) * PX) }}>
        <div className="relative" style={{ height: (END_H - START_H) * PX }}>
          {Array.from({ length: END_H - START_H }, (_, i) => (
            <span key={i} className="absolute right-2 -translate-y-1/2 text-[10px] text-zinc-400" style={{ top: i * PX }}>
              {i ? `${START_H + i}h` : ""}
            </span>
          ))}
        </div>
        {days.map((d) => (
          <div key={d} className={`relative border-l border-zinc-100 ${d === today ? "bg-blue-50/30" : ""}`} style={{ height: (END_H - START_H) * PX }}>
            {Array.from({ length: END_H - START_H }, (_, i) => (
              <span key={i} className="absolute inset-x-0 border-t border-zinc-100" style={{ top: i * PX }} />
            ))}
            {appts
              .filter((a) => dayKey(a.startAt) === d)
              .map((a) => {
                const top = ((minutesOf(a.startAt) - START_H * 60) / 60) * PX;
                const h = Math.max(20, ((a.endAt - a.startAt) / 3_600_000) * PX - 2);
                const c = colorOf(a.color);
                return (
                  <button
                    key={a.id}
                    onClick={() => onMove(a)}
                    title={`${a.name} · ${a.typeName} · ${hm(a.startAt)}`}
                    className={`absolute inset-x-1 overflow-hidden rounded-md border px-1.5 py-0.5 text-left text-[11px] leading-tight ${c.soft} ${c.text} ${a.status === "pending" ? "border-dashed" : ""}`}
                    style={{ top: Math.max(0, top), height: h }}
                  >
                    <span className="font-semibold">{hm(a.startAt)}</span> {a.name}
                  </button>
                );
              })}
          </div>
        ))}
      </div>
    </div>
  );
}

function TypesTab({
  types,
  copied,
  setCopied,
  onEdit,
  onToggle,
  onDelete,
}: {
  types: EventType[];
  copied: number | null;
  setCopied: (n: number | null) => void;
  onEdit: (t: EventType) => void;
  onToggle: (t: EventType) => void;
  onDelete: (t: EventType) => void;
}) {
  if (!types.length) {
    return (
      <div className="mt-5 rounded-2xl border border-zinc-200 bg-white px-6 py-14 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-blue-50 text-blue-600">
          <Icon name="clock" size={22} />
        </span>
        <p className="mt-3 font-semibold">Aucun type d&apos;événement pour le moment</p>
        <p className="mt-1 text-sm text-zinc-500">Crée ton premier type (consultation, essayage, appel découverte…) pour accepter des réservations.</p>
      </div>
    );
  }
  const days = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
  return (
    <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {types.map((t) => {
        const c = colorOf(t.color);
        const open = [1, 2, 3, 4, 5, 6, 0].filter((d) => t.weekly[String(d)]?.length).map((d) => days[d]);
        const url = typeof window !== "undefined" ? `${window.location.origin}/r/${t.slug}` : `/r/${t.slug}`;
        return (
          <div key={t.id} className={`flex flex-col rounded-2xl border border-zinc-200 bg-white ${t.active ? "" : "opacity-60"}`}>
            <div className={`h-1.5 rounded-t-2xl ${c.dot}`} />
            <div className="flex-1 px-5 py-4">
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold">{t.name}</p>
                <button
                  role="switch"
                  aria-checked={t.active}
                  aria-label="Type actif"
                  onClick={() => onToggle(t)}
                  className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${t.active ? "bg-blue-600" : "bg-zinc-300"}`}
                >
                  <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${t.active ? "left-4.5" : "left-0.5"}`} />
                </button>
              </div>
              <p className="mt-1 text-sm text-zinc-500">
                {t.duration} min · {MEETINGS.find((m) => m.id === t.meeting)?.label}
                {t.capacity > 1 ? ` · ${t.capacity} places` : ""}
              </p>
              <p className="mt-1 text-xs text-zinc-400">{open.length ? open.join(", ") : "Aucun jour ouvert"}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {t.offerOnly && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800">Confirmation manuelle</span>}
                {t.reminders && <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] text-zinc-600">Rappels</span>}
                {t.calendar && <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] text-zinc-600">Calendrier « {t.calendar} »</span>}
              </div>
            </div>
            <div className="flex items-center gap-1 border-t border-zinc-100 px-3 py-2">
              {t.publicPage ? (
                <button
                  onClick={() => {
                    void navigator.clipboard.writeText(url);
                    setCopied(t.id);
                    setTimeout(() => setCopied(null), 1500);
                  }}
                  className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
                >
                  <Icon name="link" size={14} />
                  {copied === t.id ? "Lien copié" : "Copier le lien de réservation"}
                </button>
              ) : (
                <span className="px-2 text-xs text-zinc-400">Pas de page publique</span>
              )}
              <button onClick={() => onEdit(t)} className="ml-auto rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" title="Modifier">
                <Icon name="pen" size={15} />
              </button>
              <button onClick={() => onDelete(t)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600" title="Supprimer">
                <Icon name="trash" size={15} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

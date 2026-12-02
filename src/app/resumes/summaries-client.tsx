"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ToggleRow } from "../agents/[id]/ui";
import { Icon, type IconName } from "../icons";

type Stats = { conversations: number; sent: number; received: number; aiReplies: number; alerts: number; bookings: number; newContacts: number; sales: number };
type Action = { title: string; detail: string; contact: string | null; jid: string | null; taskId: number | null };
type Content = { headline: string; sections: Record<string, string[]>; actions: Action[] };
type Summary = { day: string; stats: Stats; status: "ready" | "empty" | "error" | "none"; error: string | null; content: Content | null; createdAt: number | null };
type Section = { id: string; title: string; instruction: string; enabled: boolean };
type Config = { enabled: boolean; createTasks: boolean; hour: number; email: boolean; sections: Section[] };
type Data = { summary: Summary; today: string; days: string[]; config: Config };

const SECTION_ICON: Record<string, IconName> = { wins: "star", tasks: "checkCircle", alerts: "alert", sentiment: "chat", sales: "briefcase" };

function shift(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const longDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const euros = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

function Chevron({ d }: { d: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** Résumés quotidiens : la journée de la boîte de réception, rédigée par l'IA. */
export function SummariesClient({ initialDay }: { initialDay: string | null }) {
  const [day, setDay] = useState<string | null>(initialDay);
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const [trends, setTrends] = useState(false);

  const load = useCallback(async (d: string | null) => {
    const r = await fetch(`/api/summaries${d ? `?day=${d}` : ""}`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return;
    const res = (await r.json()) as Data;
    setData(res);
    if (!d) setDay(res.summary.day);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => load(day), 0);
    return () => clearTimeout(t);
  }, [day, load]);

  function go(d: string) {
    setError(null);
    setDay(d);
    const url = new URL(window.location.href);
    url.searchParams.set("day", d);
    window.history.replaceState(null, "", url);
  }

  async function generate() {
    if (!data) return;
    setBusy(true);
    setError(null);
    const r = await fetch("/api/summaries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ day: data.summary.day }) });
    const res = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) setError(res.error ?? "Rédaction impossible.");
    await load(data.summary.day);
  }

  const s = data?.summary;
  const cfg = data?.config;
  const isToday = s && data ? s.day === data.today : false;
  const tiles: { label: string; value: string | number; icon: IconName }[] = s
    ? [
        { label: "Conversations", value: s.stats.conversations, icon: "chat" },
        { label: "Envoyés", value: s.stats.sent, icon: "megaphone" },
        { label: "Reçus", value: s.stats.received, icon: "users" },
        { label: "Alertes", value: s.stats.alerts, icon: "alert" },
        { label: "Réservations", value: s.stats.bookings, icon: "calendar" },
        { label: "Nouveaux contacts", value: s.stats.newContacts, icon: "user" },
        { label: "Ventes", value: euros(s.stats.sales), icon: "card" },
      ]
    : [];

  return (
    <main className="min-h-full px-8 py-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Résumés quotidiens</h1>
          <p className="mt-1 text-zinc-500">Ce qui s&apos;est passé dans ta boîte de réception, rédigé par l&apos;IA chaque soir.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setTrends(true)} className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-700 shadow-sm hover:bg-zinc-50">
            <Icon name="chart" size={16} className="mr-1.5 inline-block align-[-3px]" />
            Tendances
          </button>
          <button onClick={() => setSettings(true)} title="Réglages des résumés" aria-label="Réglages des résumés" className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-zinc-600 shadow-sm hover:bg-zinc-50">
            <Icon name="gear" size={18} />
          </button>
        </div>
      </div>

      {cfg && !cfg.enabled && (
        <div className="mt-5 flex items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>Les résumés automatiques sont désactivés. Tu peux toujours en rédiger un à la main.</span>
          <button onClick={() => setSettings(true)} className="shrink-0 font-semibold underline">
            Réglages
          </button>
        </div>
      )}

      {data && s && (
        <>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <button onClick={() => go(shift(s.day, -1))} aria-label="Jour précédent" className="rounded-lg border border-zinc-200 bg-white p-2 text-zinc-600 hover:bg-zinc-50">
              <Chevron d="M15 6l-6 6 6 6" />
            </button>
            <label className="relative flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm font-medium">
              <Icon name="calendar" size={16} className="text-blue-600" />
              <span className="first-letter:uppercase">{longDate(s.day)}</span>
              <input type="date" value={s.day} max={data.today} onChange={(e) => e.target.value && go(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Choisir une date" />
            </label>
            <button onClick={() => go(shift(s.day, 1))} disabled={isToday} aria-label="Jour suivant" className="rounded-lg border border-zinc-200 bg-white p-2 text-zinc-600 hover:bg-zinc-50 disabled:opacity-40">
              <Chevron d="M9 6l6 6-6 6" />
            </button>
            {!isToday && (
              <button onClick={() => go(data.today)} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-blue-600 hover:bg-blue-50">
                Aujourd&apos;hui
              </button>
            )}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
            {tiles.map((t) => (
              <div key={t.label} className="rounded-2xl border border-zinc-200 bg-white px-4 py-3">
                <Icon name={t.icon} size={16} className="text-blue-600" />
                <p className="mt-2 text-2xl font-bold tabular-nums">{t.value}</p>
                <p className="text-xs text-zinc-500">{t.label}</p>
              </div>
            ))}
          </div>

          {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          <div className="mt-5">
            {busy ? (
              <Empty icon="sparkles" title="L'IA rédige le résumé…" text="Elle lit les conversations de la journée. Cela prend en général 10 à 30 secondes." />
            ) : s.status === "ready" && s.content ? (
              <SummaryView s={s} cfg={data.config} onRegenerate={generate} />
            ) : s.status === "empty" || (s.status === "none" && s.stats.conversations === 0) ? (
              <Empty icon="chat" title="Aucune conversation ce jour-là" text="Rien à résumer : aucun message reçu ni envoyé." />
            ) : s.status === "error" ? (
              <Empty icon="alert" title="Le résumé n'a pas pu être rédigé" text={s.error ?? "Erreur inconnue."}>
                <button onClick={generate} className="mt-4 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
                  Réessayer
                </button>
              </Empty>
            ) : (
              <Empty
                icon="sparkles"
                title="Pas encore de résumé pour ce jour"
                text={isToday && data.config.enabled ? `Il sera rédigé automatiquement ce soir à ${data.config.hour} h. Tu peux aussi le demander maintenant.` : "Tu peux le demander maintenant."}
              >
                <button onClick={generate} className="mt-4 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
                  <Icon name="sparkles" size={16} className="mr-1.5 inline-block align-[-3px]" />
                  Rédiger maintenant
                </button>
              </Empty>
            )}
          </div>
        </>
      )}

      {settings && cfg && (
        <SettingsModal
          cfg={cfg}
          onClose={() => setSettings(false)}
          onSaved={() => {
            setSettings(false);
            void load(day);
          }}
        />
      )}
      {trends && <TrendsModal onClose={() => setTrends(false)} />}
    </main>
  );
}

function Empty({ icon, title, text, children }: { icon: IconName; title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white px-6 py-14 text-center">
      <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-blue-50 text-blue-600">
        <Icon name={icon} size={22} />
      </span>
      <p className="mt-3 font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-zinc-500">{text}</p>
      {children}
    </div>
  );
}

function SummaryView({ s, cfg, onRegenerate }: { s: Summary; cfg: Config; onRegenerate: () => void }) {
  const c = s.content!;
  const sections = cfg.sections.filter((x) => x.enabled && x.id in c.sections);
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white px-6 py-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="max-w-3xl text-lg font-semibold text-zinc-900">{c.headline}</p>
          <button onClick={onRegenerate} className="shrink-0 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50">
            Réécrire
          </button>
        </div>
        {s.createdAt && <p className="mt-1 text-xs text-zinc-500">Rédigé le {new Date(s.createdAt).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {sections.map((sec) => (
          <section key={sec.id} className="rounded-2xl border border-zinc-200 bg-white px-5 py-4">
            <h3 className="flex items-center gap-2 font-semibold">
              <Icon name={SECTION_ICON[sec.id] ?? "note"} size={16} className="text-blue-600" />
              {sec.title}
            </h3>
            {c.sections[sec.id].length ? (
              <ul className="mt-3 space-y-2 text-sm leading-relaxed text-zinc-700">
                {c.sections[sec.id].map((p, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-blue-400" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-zinc-400">Aucune activité pour cette section.</p>
            )}
          </section>
        ))}
      </div>

      {c.actions.length > 0 && (
        <section className="rounded-2xl border border-zinc-200 bg-white px-5 py-4">
          <h3 className="flex items-center gap-2 font-semibold">
            <Icon name="checkCircle" size={16} className="text-blue-600" />
            Actions à faire
          </h3>
          <ul className="mt-3 divide-y divide-zinc-100">
            {c.actions.map((a, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-zinc-900">{a.title}</p>
                  <p className="text-zinc-500">
                    {a.detail}
                    {a.contact && <span className="text-zinc-400"> · {a.contact}</span>}
                  </p>
                </div>
                {a.jid && (
                  <Link href={`/?c=${encodeURIComponent(a.jid)}`} className="rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100">
                    Discussion
                  </Link>
                )}
                {a.taskId && (
                  <Link href="/taches" className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100">
                    Tâche créée
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Modal({ title, text, icon, onClose, children, footer }: { title: string; text: string; icon: IconName; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-lg bg-white shadow-[0_0_20px_rgba(0,0,0,0.1)]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b border-zinc-200 px-6 py-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <Icon name={icon} size={18} />
          </span>
          <div className="flex-1">
            <h2 className="font-semibold">{title}</h2>
            <p className="text-sm text-zinc-500">{text}</p>
          </div>
          <button onClick={onClose} aria-label="Fermer" className="text-zinc-400 hover:text-zinc-700">
            ✕
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-5">{children}</div>
        <div className="flex justify-end gap-2 border-t border-zinc-200 px-6 py-3">{footer}</div>
      </div>
    </div>
  );
}

function SettingsModal({ cfg, onClose, onSaved }: { cfg: Config; onClose: () => void; onSaved: () => void }) {
  const [c, setC] = useState<Config>(cfg);
  const [saving, setSaving] = useState(false);
  const move = (i: number, d: number) => {
    const next = [...c.sections];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setC({ ...c, sections: next });
  };
  const setSec = (i: number, patch: Partial<Section>) => setC({ ...c, sections: c.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) });

  async function save() {
    setSaving(true);
    const r = await fetch("/api/summaries/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c) });
    setSaving(false);
    if (r.ok) onSaved();
  }

  return (
    <Modal
      title="Réglages des résumés"
      text="Quand et comment l'IA rédige le résumé, et quelles sections elle remplit."
      icon="gear"
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="rounded-md bg-[#6f6f6f] px-4 py-2 text-sm text-white hover:bg-[#5a5d61]">
            Annuler
          </button>
          <button onClick={save} disabled={saving} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60">
            Enregistrer
          </button>
        </>
      }
    >
      <ToggleRow title="Résumé automatique chaque soir" description="L'IA rédige le résumé de la journée à l'heure choisie (heure de Paris)." checked={c.enabled} onChange={(v) => setC({ ...c, enabled: v })} />
      {c.enabled && (
        <label className="flex items-center gap-2 px-1 text-sm text-zinc-600">
          Rédiger le résumé à
          <select value={c.hour} onChange={(e) => setC({ ...c, hour: Number(e.target.value) })} className="rounded-lg border border-zinc-200 px-2 py-1">
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {h} h
              </option>
            ))}
          </select>
        </label>
      )}
      <ToggleRow
        title="Recevoir le résumé par e-mail"
        description="Envoyé aux membres de l'équipe qui reçoivent les alertes par e-mail (Paramètres → Profil)."
        checked={c.email}
        onChange={(v) => setC({ ...c, email: v })}
      />
      <ToggleRow
        title="Créer des tâches à partir des actions à faire"
        description="Sinon, le résumé liste toujours les actions, mais n'ajoute rien au tableau des tâches."
        checked={c.createTasks}
        onChange={(v) => setC({ ...c, createTasks: v })}
      />

      <p className="pt-2 text-xs font-semibold tracking-wide text-zinc-500 uppercase">Sections</p>
      {c.sections.map((s, i) => (
        <div key={s.id} className={`rounded-xl border border-zinc-200 p-3 ${s.enabled ? "" : "opacity-60"}`}>
          <div className="flex items-center gap-1">
            <button disabled={i === 0} onClick={() => move(i, -1)} title="Monter" className="rounded p-1 text-zinc-400 hover:bg-zinc-100 disabled:opacity-30">
              <Chevron d="M6 15l6-6 6 6" />
            </button>
            <button disabled={i === c.sections.length - 1} onClick={() => move(i, 1)} title="Descendre" className="rounded p-1 text-zinc-400 hover:bg-zinc-100 disabled:opacity-30">
              <Chevron d="M6 9l6 6 6-6" />
            </button>
            <input value={s.title} maxLength={60} onChange={(e) => setSec(i, { title: e.target.value })} className="mx-2 flex-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium" />
            <button
              role="switch"
              aria-checked={s.enabled}
              aria-label={`Section ${s.title}`}
              onClick={() => setSec(i, { enabled: !s.enabled })}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${s.enabled ? "bg-blue-600" : "bg-zinc-300"}`}
            >
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${s.enabled ? "left-5.5" : "left-0.5"}`} />
            </button>
          </div>
          <textarea
            value={s.instruction}
            maxLength={400}
            rows={2}
            onChange={(e) => setSec(i, { instruction: e.target.value })}
            placeholder="Consigne facultative : sur quoi l'IA doit se concentrer pour cette section."
            className="mt-2 w-full resize-y rounded-lg border border-zinc-200 px-3 py-1.5 text-sm"
          />
        </div>
      ))}
    </Modal>
  );
}

function TrendsModal({ onClose }: { onClose: () => void }) {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ trends: { title: string; detail: string; days: number }[]; analyzed: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    setRes(null);
    const r = await fetch("/api/summaries/trends", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ days }) });
    const d = (await r.json().catch(() => ({}))) as { error?: string; trends?: { title: string; detail: string; days: number }[]; analyzed?: number };
    setBusy(false);
    if (!r.ok) setError(d.error ?? "Analyse impossible.");
    else setRes({ trends: d.trends ?? [], analyzed: d.analyzed ?? 0 });
  }

  return (
    <Modal
      title="Analyser une période plus longue"
      text="Seules les tendances vues sur deux jours ou plus sont retenues : une journée chargée n'est pas une tendance."
      icon="chart"
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100">
            Fermer
          </button>
          <button onClick={run} disabled={busy} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60">
            {busy ? "Analyse en cours…" : "Analyser"}
          </button>
        </>
      }
    >
      <div className="flex flex-wrap gap-2">
        {([7, 30, 90] as const).map((d) => (
          <button
            key={d}
            onClick={() => setDays(d)}
            className={`rounded-full border px-3.5 py-1.5 text-sm ${days === d ? "border-blue-600 bg-blue-600 font-medium text-white" : "border-zinc-200 text-zinc-700 hover:bg-zinc-50"}`}
          >
            Les {d} derniers jours
          </button>
        ))}
      </div>
      {error && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{error}</p>}
      {res && (
        <>
          <p className="text-sm text-zinc-500">{res.analyzed} jours de résumés analysés.</p>
          {res.trends.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-6 text-center text-sm text-zinc-500">Aucune tendance nette sur cette période.</p>
          ) : (
            <ul className="space-y-2">
              {res.trends.map((t, i) => (
                <li key={i} className="rounded-xl border border-zinc-200 px-4 py-3">
                  <p className="flex items-center justify-between gap-2 font-medium">
                    {t.title}
                    <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-xs text-blue-700">{t.days} jours</span>
                  </p>
                  <p className="mt-1 text-sm text-zinc-600">{t.detail}</p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Modal>
  );
}

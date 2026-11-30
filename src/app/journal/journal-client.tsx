"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Icon, type IconName } from "../icons";

type Err = {
  id: number;
  code: string;
  category: string;
  title: string;
  fix: string;
  href: string | null;
  action: string | null;
  detail: string | null;
  contact: string | null;
  count: number;
  firstAt: number;
  lastAt: number;
  resolved: boolean;
};

const CAT_ICON: Record<string, IconName> = { canaux: "plug", ia: "chip", campagnes: "sparkles", diffusions: "megaphone", emails: "file", systeme: "gear" };
const STATUS = [
  { id: "open", label: "À traiter" },
  { id: "resolved", label: "Réglées" },
  { id: "all", label: "Toutes" },
] as const;

function ago(ts: number, now: number) {
  const m = Math.round((now - ts) / 60_000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  return new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Journal des erreurs : ce qui a empêché l'application de travailler, et comment le régler. */
export function JournalClient() {
  const [errors, setErrors] = useState<Err[] | null>(null);
  const [cats, setCats] = useState<Record<string, string>>({});
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState<(typeof STATUS)[number]["id"]>("open");
  const [open, setOpen] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    const q = new URLSearchParams({ status });
    if (category) q.set("category", category);
    const r = await fetch(`/api/errors?${q}`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return;
    const d = (await r.json()) as { errors: Err[]; categories: Record<string, string> };
    setErrors(d.errors);
    setCats(d.categories);
    setNow(Date.now());
  }, [status, category]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    const i = setInterval(load, 30_000);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, [load]);

  async function resolve(id: number | "all", resolved = true) {
    await fetch("/api/errors", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, resolved }) });
    await load();
  }

  const openCount = errors?.filter((e) => !e.resolved).length ?? 0;

  return (
    <main className="min-h-full px-8 py-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Journal des erreurs</h1>
          <p className="mt-1 text-zinc-500">Ce qui a empêché l&apos;application de travailler (canal déconnecté, réponse IA bloquée, publication ratée…) et comment le régler.</p>
        </div>
        {status !== "resolved" && openCount > 0 && (
          <button onClick={() => resolve("all")} className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-700 shadow-sm hover:bg-zinc-50">
            <Icon name="check" size={16} className="mr-1 inline-block align-[-3px]" />
            Tout marquer comme réglé
          </button>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-zinc-200 bg-white p-0.5">
          {STATUS.map((s) => (
            <button
              key={s.id}
              onClick={() => setStatus(s.id)}
              className={`rounded-md px-3 py-1.5 text-sm ${status === s.id ? "bg-blue-600 font-medium text-white" : "text-zinc-600 hover:bg-zinc-50"}`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm">
          <option value="">Toutes les catégories</option>
          {Object.entries(cats).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        {errors === null ? (
          <p className="p-8 text-center text-sm text-zinc-400">Chargement…</p>
        ) : errors.length === 0 ? (
          <div className="p-12 text-center">
            <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
              <Icon name="checkCircle" size={24} />
            </span>
            <p className="mt-3 font-semibold">{status === "open" ? "Aucune erreur à traiter" : "Rien ici"}</p>
            <p className="mt-1 text-sm text-zinc-500">Tout fonctionne. Les problèmes apparaîtront ici avec la marche à suivre.</p>
          </div>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {errors.map((e) => (
              <li key={e.id} className={e.resolved ? "bg-zinc-50/60" : ""}>
                <button onClick={() => setOpen(open === e.id ? null : e.id)} className="flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-zinc-50">
                  <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${e.resolved ? "bg-zinc-100 text-zinc-400" : "bg-red-50 text-red-600"}`}>
                    <Icon name={CAT_ICON[e.category] ?? "alert"} size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-zinc-400">{e.code}</span>
                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-zinc-500 uppercase">{cats[e.category] ?? e.category}</span>
                      {e.count > 1 && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700">×{e.count}</span>}
                      {e.resolved && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">Réglée</span>}
                    </span>
                    <span className={`mt-0.5 block truncate font-medium ${e.resolved ? "text-zinc-500" : "text-zinc-900"}`}>
                      {e.title}
                      {e.contact && <span className="font-normal text-zinc-500"> · {e.contact}</span>}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm text-zinc-400">{now ? ago(e.lastAt, now) : ""}</span>
                </button>
                {open === e.id && (
                  <div className="space-y-3 px-5 pb-5 pl-[4.75rem] text-sm">
                    <p className="text-zinc-700">{e.fix}</p>
                    {e.detail && <p className="rounded-lg bg-zinc-50 px-3 py-2 font-mono text-xs break-words text-zinc-500">{e.detail}</p>}
                    {e.count > 1 && now > 0 && (
                      <p className="text-xs text-zinc-400">
                        {e.count} fois, depuis {ago(e.firstAt, now)}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {e.href && e.action && (
                        <Link href={e.href} className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700">
                          {e.action}
                        </Link>
                      )}
                      <button onClick={() => resolve(e.id, !e.resolved)} className="rounded-lg border border-zinc-200 px-3 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50">
                        {e.resolved ? "Rouvrir" : "Marquer comme réglée"}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}

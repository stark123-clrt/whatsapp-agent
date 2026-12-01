"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { nodeDef, type Automation } from "@/lib/automation-types";
import { Icon, type IconName } from "../icons";

const ago = (ts: number) => {
  const m = Math.round((Date.now() - ts) / 60_000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.round(h / 24)} j`;
};

/** Liste des automatisations : compteurs, dossiers, activation, historique, copie, suppression. */
export function AutomationsClient() {
  const router = useRouter();
  const [list, setList] = useState<Automation[] | null>(null);
  const [tab, setTab] = useState<"all" | "on" | "off">("all");
  const [folder, setFolder] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/automations", { cache: "no-store" }).catch(() => null);
    if (r?.ok) setList(((await r.json()) as { automations: Automation[] }).automations);
  }, []);
  useEffect(() => {
    const t = setTimeout(load, 0);
    const i = setInterval(load, 30_000);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, [load]);

  async function call(url: string, method: string, body?: unknown) {
    setError(null);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const d = (await r.json().catch(() => ({}))) as { error?: string; automation?: Automation };
    if (!r.ok) setError(d.error ?? "Action impossible.");
    await load();
    return r.ok ? d : null;
  }

  async function create() {
    setCreating(true);
    const d = await call("/api/automations", "POST", { folder });
    setCreating(false);
    if (d?.automation) router.push(`/automatisations/${d.automation.id}`);
  }

  const folders = useMemo(() => [...new Set((list ?? []).map((a) => a.folder).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "fr")), [list]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (list ?? []).filter(
      (a) =>
        (tab === "all" || (tab === "on" ? a.enabled : !a.enabled)) &&
        (folder === null || a.folder === folder) &&
        (!q || a.name.toLowerCase().includes(q) || (a.description ?? "").toLowerCase().includes(q)),
    );
  }, [list, tab, folder, search]);

  const stats: { label: string; value: number; icon: IconName; cls: string }[] = [
    { label: "Total", value: list?.length ?? 0, icon: "robot", cls: "bg-zinc-100 text-zinc-600" },
    { label: "Activées", value: list?.filter((a) => a.enabled).length ?? 0, icon: "play", cls: "bg-emerald-50 text-emerald-600" },
    { label: "En pause", value: list?.filter((a) => !a.enabled).length ?? 0, icon: "pause", cls: "bg-amber-50 text-amber-600" },
    { label: "Exécutions", value: list?.reduce((n, a) => n + (a.runs ?? 0), 0) ?? 0, icon: "chart", cls: "bg-blue-50 text-blue-600" },
  ];

  return (
    <main className="min-h-full px-8 py-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Automatisations</h1>
          <p className="mt-1 text-zinc-500">Des scénarios qui tournent tout seuls : un déclencheur, des conditions et des actions sur tes canaux, ton CRM et tes rendez-vous.</p>
        </div>
        <button onClick={create} disabled={creating} className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60">
          <Icon name="plus" size={16} className="mr-1 inline-block align-[-3px]" />
          Nouvelle automatisation
        </button>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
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
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher une automatisation…" className="w-full rounded-lg border border-zinc-200 bg-white py-2 pr-3 pl-9 text-sm" />
        </div>
        <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-1">
          {(
            [
              ["all", "Toutes"],
              ["on", "Activées"],
              ["off", "En pause"],
            ] as const
          ).map(([id, l]) => (
            <button key={id} onClick={() => setTab(id)} className={`rounded-md px-3 py-1.5 text-sm ${tab === id ? "bg-blue-600 font-medium text-white" : "text-zinc-600 hover:bg-zinc-50"}`}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {folders.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => setFolder(null)} className={`rounded-full border px-3 py-1 text-xs ${folder === null ? "border-blue-600 bg-blue-50 font-semibold text-blue-700" : "border-zinc-200 bg-white text-zinc-600"}`}>
            Tous les dossiers
          </button>
          {folders.map((f) => (
            <button key={f} onClick={() => setFolder(f)} className={`flex items-center gap-1 rounded-full border px-3 py-1 text-xs ${folder === f ? "border-blue-600 bg-blue-50 font-semibold text-blue-700" : "border-zinc-200 bg-white text-zinc-600"}`}>
              <Icon name="file" size={12} />
              {f}
            </button>
          ))}
        </div>
      )}

      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {!list ? (
        <p className="mt-8 text-sm text-zinc-400">Chargement…</p>
      ) : !list.length ? (
        <div className="mt-8 rounded-2xl border border-dashed border-zinc-300 bg-white px-6 py-12 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <Icon name="robot" size={22} />
          </span>
          <p className="mt-3 font-semibold">Aucune automatisation pour l&apos;instant</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-zinc-500">
            Par exemple : quand un contact demande les prix, ajouter le tag « Intéressé », attendre 1 jour, puis le relancer avec l&apos;IA s&apos;il n&apos;a pas répondu.
          </p>
          <button onClick={create} className="mt-4 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
            Créer ma première automatisation
          </button>
        </div>
      ) : (
        <div className="mt-4 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-semibold tracking-wide text-zinc-500 uppercase">
              <tr>
                <th className="px-4 py-3">Automatisation</th>
                <th className="px-4 py-3">Déclencheur</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3">Exécutions</th>
                <th className="px-4 py-3">Mise à jour</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((a) => {
                const triggers = a.graph.nodes.filter((n) => nodeDef(n.kind)?.family === "trigger");
                return (
                  <tr key={a.id} className="border-t border-zinc-100 hover:bg-zinc-50/60">
                    <td className="max-w-md px-4 py-3">
                      <Link href={`/automatisations/${a.id}`} className="font-semibold hover:text-blue-700">
                        {a.name}
                      </Link>
                      <p className="truncate text-xs text-zinc-500">{a.description || "Aucune description"}</p>
                      {a.folder && <p className="mt-0.5 text-[11px] text-zinc-400">Dossier : {a.folder}</p>}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-600">{triggers.length ? triggers.map((t) => nodeDef(t.kind)?.label).join(", ") : <span className="text-zinc-400">Aucun</span>}</td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => call(`/api/automations/${a.id}`, "PATCH", { enabled: !a.enabled })}
                        className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-semibold ${a.enabled ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}
                        title={a.enabled ? "Mettre en pause" : "Activer"}
                      >
                        <span className={`relative h-4 w-7 rounded-full transition ${a.enabled ? "bg-emerald-500" : "bg-zinc-300"}`}>
                          <span className={`absolute top-0.5 size-3 rounded-full bg-white transition ${a.enabled ? "left-3.5" : "left-0.5"}`} />
                        </span>
                        {a.enabled ? "Activée" : "En pause"}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-600">
                      <span className="font-semibold tabular-nums">{a.runs ?? 0}</span>
                      {a.lastRunAt ? <span className="text-zinc-400"> · dernière {ago(a.lastRunAt)}</span> : null}
                      {a.failed ? <span className="ml-1 rounded bg-red-50 px-1.5 py-0.5 font-semibold text-red-700">{a.failed} échec(s)</span> : null}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-500">{ago(a.updatedAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1 text-zinc-500">
                        <Link href={`/automatisations/${a.id}/historique`} title="Historique des exécutions" className="rounded-lg p-1.5 hover:bg-zinc-100 hover:text-zinc-800">
                          <Icon name="list" size={16} />
                        </Link>
                        <button
                          title="Déplacer vers un dossier"
                          onClick={() => {
                            const f = prompt("Nom du dossier (vide pour le retirer du dossier) :", a.folder ?? "");
                            if (f !== null) void call(`/api/automations/${a.id}`, "PATCH", { folder: f });
                          }}
                          className="rounded-lg p-1.5 hover:bg-zinc-100 hover:text-zinc-800"
                        >
                          <Icon name="file" size={16} />
                        </button>
                        <button title="Dupliquer" onClick={() => call("/api/automations", "POST", { duplicateOf: a.id })} className="rounded-lg p-1.5 hover:bg-zinc-100 hover:text-zinc-800">
                          <Icon name="copy" size={16} />
                        </button>
                        <button
                          title="Supprimer"
                          onClick={() => {
                            if (confirm(`Supprimer « ${a.name} » et son historique ? Les contacts et messages ne sont pas touchés.`)) void call(`/api/automations/${a.id}`, "DELETE");
                          }}
                          className="rounded-lg p-1.5 hover:bg-red-50 hover:text-red-600"
                        >
                          <Icon name="trash" size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!shown.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-zinc-400">
                    Aucune automatisation ne correspond.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { RUN_STATUS, type Automation, type Run, type RunStatus } from "@/lib/automation-types";
import { Icon } from "../../../icons";
import { duration, RunDetail, StatusBadge, time } from "../../run-detail";

/** Historique des exécutions d'une automatisation, avec le détail étape par étape. */
export function RunsClient({ id }: { id: number }) {
  const [auto, setAuto] = useState<Automation | null>(null);
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [status, setStatus] = useState<"" | RunStatus>("");
  const [selected, setSelected] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [a, r] = await Promise.all([
      fetch(`/api/automations/${id}`, { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null),
      fetch(`/api/automations/${id}/runs${status ? `?status=${status}` : ""}`, { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null),
    ]);
    if (a) setAuto((a as { automation: Automation }).automation);
    if (r) setRuns((r as { runs: Run[] }).runs);
  }, [id, status]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    const i = setInterval(load, 5_000);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, [load]);

  async function act(runId: number, action: string) {
    setError(null);
    const r = await fetch(`/api/automations/runs/${runId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    const d = (await r.json().catch(() => ({}))) as { error?: string; runId?: number };
    if (!r.ok) setError(d.error ?? "Action impossible.");
    if (d.runId) setSelected(d.runId);
    await load();
  }

  const run = runs?.find((r) => r.id === selected) ?? null;

  return (
    <main className="min-h-full px-8 py-7">
      <Link href={`/automatisations/${id}`} className="inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-800">
        ‹ Retour à l&apos;éditeur
      </Link>
      <h1 className="mt-2 text-3xl font-bold tracking-tight">Historique des exécutions</h1>
      <p className="mt-1 text-zinc-500">{auto?.name ?? "…"}</p>

      <div className="mt-5 flex flex-wrap gap-2">
        {(["", "running", "waiting", "success", "failed", "cancelled"] as const).map((s) => (
          <button key={s || "all"} onClick={() => setStatus(s)} className={`rounded-full border px-3 py-1 text-xs ${status === s ? "border-blue-600 bg-blue-50 font-semibold text-blue-700" : "border-zinc-200 bg-white text-zinc-600"}`}>
            {s ? RUN_STATUS[s].label : "Toutes"}
          </button>
        ))}
      </div>
      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-semibold tracking-wide text-zinc-500 uppercase">
              <tr>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3">Déclencheur</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Durée</th>
                <th className="px-4 py-3">Démarrée</th>
              </tr>
            </thead>
            <tbody>
              {(runs ?? []).map((r) => (
                <tr key={r.id} onClick={() => setSelected(r.id)} className={`cursor-pointer border-t border-zinc-100 ${selected === r.id ? "bg-blue-50/60" : "hover:bg-zinc-50"}`}>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={r.status} test={r.test} />
                  </td>
                  <td className="px-4 py-2.5 text-xs text-zinc-600">{r.trigger}</td>
                  <td className="px-4 py-2.5 text-xs">{r.contactName ?? <span className="text-zinc-400">—</span>}</td>
                  <td className="px-4 py-2.5 text-xs text-zinc-500 tabular-nums">{duration(r)}</td>
                  <td className="px-4 py-2.5 text-xs text-zinc-500">{time(r.startedAt)}</td>
                </tr>
              ))}
              {runs && !runs.length && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-zinc-400">
                    Aucune exécution pour l&apos;instant.
                  </td>
                </tr>
              )}
              {!runs && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-zinc-400">
                    Chargement…
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <aside className="rounded-2xl border border-zinc-200 bg-zinc-50/60 p-4">
          {run ? (
            <RunDetail run={run} onAction={(a) => act(run.id, a)} />
          ) : (
            <div className="flex h-full min-h-40 flex-col items-center justify-center text-center text-sm text-zinc-400">
              <Icon name="list" size={22} />
              <p className="mt-2">Clique sur une exécution pour voir ses étapes.</p>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}

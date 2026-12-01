"use client";

import Link from "next/link";
import { RUN_STATUS, type Run, type RunStatus } from "@/lib/automation-types";

const TONE: Record<string, string> = {
  blue: "bg-blue-50 text-blue-700",
  amber: "bg-amber-50 text-amber-800",
  emerald: "bg-emerald-50 text-emerald-700",
  red: "bg-red-50 text-red-700",
  zinc: "bg-zinc-100 text-zinc-600",
};
const STEP: Record<string, { label: string; cls: string; dot: string }> = {
  done: { label: "Terminé", cls: "text-emerald-700", dot: "bg-emerald-500" },
  failed: { label: "Échoué", cls: "text-red-700", dot: "bg-red-500" },
  skipped: { label: "Ignoré", cls: "text-zinc-500", dot: "bg-zinc-300" },
  waiting: { label: "En attente", cls: "text-amber-700", dot: "bg-amber-400" },
};

export const time = (ts: number) => new Date(ts).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });
export const duration = (r: Run) => {
  const ms = (r.finishedAt ?? Date.now()) - r.startedAt;
  return ms < 1000 ? `${ms} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 60_000)} min`;
};

export function StatusBadge({ status, test }: { status: RunStatus; test?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[RUN_STATUS[status].tone]}`}>{RUN_STATUS[status].label}</span>
      {test && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700">Simulation</span>}
    </span>
  );
}

function Value({ v }: { v: unknown }) {
  if (v === null || v === undefined || v === "") return <span className="text-zinc-400">—</span>;
  if (typeof v === "object") return <pre className="max-h-40 overflow-auto rounded bg-zinc-50 p-2 text-[11px] whitespace-pre-wrap">{JSON.stringify(v, null, 2)}</pre>;
  return <span className="whitespace-pre-wrap">{String(v)}</span>;
}

/** Détail d'une exécution : erreur, données du déclencheur, étapes une par une. */
export function RunDetail({ run, onAction }: { run: Run; onAction?: (action: "cancel" | "replay" | "replay-test") => void }) {
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={run.status} test={run.test} />
        <span className="text-xs text-zinc-500">
          {run.trigger} · {time(run.startedAt)} · {duration(run)}
        </span>
        {run.contactName && run.jid && (
          <Link href={`/?c=${encodeURIComponent(run.jid)}`} className="text-xs font-medium text-blue-700 hover:underline">
            {run.contactName}
          </Link>
        )}
      </div>
      {run.status === "waiting" && run.resumeAt && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Reprise prévue le {time(run.resumeAt)} (ou dès que le contact répond, selon l&apos;étape).</p>}
      {run.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">{run.error}</p>}
      {onAction && (
        <div className="flex flex-wrap gap-2">
          {run.status === "waiting" && (
            <button onClick={() => onAction("cancel")} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium hover:bg-zinc-50">
              Annuler l&apos;exécution
            </button>
          )}
          <button onClick={() => onAction("replay-test")} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium hover:bg-zinc-50">
            Rejouer en simulation
          </button>
          <button
            onClick={() => {
              if (confirm("Rejouer pour de vrai ? Les messages et modifications seront de nouveau appliqués.")) onAction("replay");
            }}
            className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium hover:bg-zinc-50"
          >
            Rejouer pour de vrai
          </button>
        </div>
      )}

      <div>
        <p className="mb-2 text-xs font-semibold tracking-wide text-zinc-500 uppercase">Étapes</p>
        <ol className="space-y-2">
          {run.steps.map((s, i) => (
            <li key={i} className="rounded-xl border border-zinc-200 bg-white px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="flex size-5 items-center justify-center rounded-full bg-zinc-100 text-[10px] font-bold text-zinc-600">{i + 1}</span>
                <span className={`size-2 rounded-full ${STEP[s.status].dot}`} />
                <span className="font-medium">{s.label}</span>
                <span className={`ml-auto text-xs ${STEP[s.status].cls}`}>{STEP[s.status].label}</span>
              </div>
              {s.error && <p className="mt-1 text-xs text-red-700">{s.error}</p>}
              {s.output && typeof s.output === "object" && Object.keys(s.output as object).length > 0 ? (
                <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                  {Object.entries(s.output as Record<string, unknown>).map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-zinc-500">{k}</dt>
                      <dd className="min-w-0 text-zinc-800">
                        <Value v={v} />
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </li>
          ))}
          {!run.steps.length && <li className="text-xs text-zinc-400">Aucune étape exécutée pour l&apos;instant.</li>}
        </ol>
      </div>

      <details className="rounded-xl border border-zinc-200 bg-white px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-zinc-600">Données du déclencheur</summary>
        <pre className="mt-2 max-h-64 overflow-auto text-[11px] whitespace-pre-wrap">{JSON.stringify(run.data, null, 2)}</pre>
      </details>
    </div>
  );
}

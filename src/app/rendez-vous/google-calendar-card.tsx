"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "../icons";

type Status = { available: boolean; connected: boolean; email: string | null; push: boolean; blockBusy: boolean; lastSync: number | null; lastError: string | null; busyCount: number };

const ago = (ts: number) => {
  const m = Math.round((Date.now() - ts) / 60_000);
  return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : `il y a ${Math.round(m / 60)} h`;
};

/**
 * Connexion à Google Agenda : état, réglages, synchronisation, déconnexion.
 * `newTab` : la connexion s'ouvre dans un nouvel onglet (l'assistant de configuration reste ouvert),
 * et l'état est relu quand on revient sur cet onglet.
 */
export function GoogleCalendarCard({ onChange, newTab = false }: { onChange: () => void; newTab?: boolean }) {
  const [s, setS] = useState<Status | null>(null);
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/google-calendar", { cache: "no-store" }).catch(() => null);
    if (r?.ok) setS((await r.json()) as Status);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      // Retour de Google : message de résultat, puis on nettoie l'adresse.
      const url = new URL(window.location.href);
      const g = url.searchParams.get("gcal");
      if (g) {
        setFlash(g === "ok" ? { ok: true, text: "Google Agenda est connecté : tes rendez-vous y sont envoyés et tes occupations bloquent les créneaux." } : { ok: false, text: g });
        url.searchParams.delete("gcal");
        window.history.replaceState(null, "", url.toString());
        onChange();
      }
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [load, onChange]);

  useEffect(() => {
    if (!newTab) return;
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [newTab, load]);

  async function call(method: string, body?: unknown) {
    setBusy(true);
    const r = await fetch("/api/google-calendar", { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const d = (await r.json().catch(() => ({}))) as Status & { error?: string; pushed?: number };
    setBusy(false);
    if (!r.ok) return setFlash({ ok: false, text: d.error ?? "Action impossible." });
    setS(d);
    if (method === "POST") setFlash({ ok: true, text: `Synchronisé${d.pushed ? ` : ${d.pushed} rendez-vous envoyé(s) dans Google` : ""}.` });
    onChange();
  }

  if (!s) return null;

  return (
    <div className="mt-5 rounded-lg border border-zinc-200 bg-white px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
          <Icon name="calendar" size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Google Agenda</p>
          {s.connected ? (
            <p className="text-xs text-zinc-500">
              Connecté à <b className="text-zinc-700">{s.email}</b>
              {s.lastSync ? ` · synchronisé ${ago(s.lastSync)}` : ""}
              {s.blockBusy ? ` · ${s.busyCount} occupation(s) à venir prises en compte` : ""}
            </p>
          ) : (
            <p className="text-xs text-zinc-500">Tes rendez-vous apparaissent dans ton Google Agenda, et tes occupations Google bloquent les créneaux proposés par l&apos;IA.</p>
          )}
        </div>
        {!s.connected ? (
          s.available ? (
            <a
              href="/api/google-calendar/connect"
              {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
              Connecter Google Agenda
            </a>
          ) : (
            <span className="text-xs text-zinc-400">Connexion Google non configurée sur le serveur</span>
          )
        ) : (
          <div className="flex flex-wrap gap-2">
            <button onClick={() => call("POST")} disabled={busy} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm hover:bg-zinc-50 disabled:opacity-50">
              Synchroniser
            </button>
            <button
              onClick={() => {
                if (confirm("Déconnecter Google Agenda ? Les rendez-vous déjà créés dans Google y restent.")) void call("DELETE");
              }}
              disabled={busy}
              className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              Déconnecter
            </button>
          </div>
        )}
      </div>
      {s.connected && (
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 border-t border-zinc-100 pt-3 text-sm">
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={s.push} onChange={(e) => call("PATCH", { push: e.target.checked })} className="size-4 accent-blue-600" />
            Ajouter mes rendez-vous dans Google Agenda
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={s.blockBusy} onChange={(e) => call("PATCH", { blockBusy: e.target.checked })} className="size-4 accent-blue-600" />
            Bloquer les créneaux où je suis occupé dans Google
          </label>
        </div>
      )}
      {s.connected && s.lastError && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{s.lastError}</p>}
      {flash && (
        <p className={`mt-2 flex items-center justify-between rounded-lg px-3 py-2 text-xs ${flash.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
          {flash.text}
          <button onClick={() => setFlash(null)} className="px-1" aria-label="Fermer">
            ×
          </button>
        </p>
      )}
    </div>
  );
}

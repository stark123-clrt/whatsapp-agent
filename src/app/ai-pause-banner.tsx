"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "./icons";

/** Bandeau visible sur toutes les pages quand l'interrupteur général « pause de l'IA » est activé. */
export function AiPauseBanner() {
  const pathname = usePathname();
  const isPublic = pathname.startsWith("/w/") || pathname.startsWith("/r/") || pathname === "/confidentialite" || pathname.startsWith("/invitation/") || pathname === "/login";
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetch("/api/settings/general", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { aiPausedAll?: boolean } | null) => setPaused(Boolean(d?.aiPausedAll)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (isPublic) return;
    const t = setTimeout(load, 0);
    const i = setInterval(load, 20_000);
    // Les Paramètres préviennent tout de suite quand l'interrupteur change.
    window.addEventListener("ai-pause-changed", load);
    return () => {
      clearTimeout(t);
      clearInterval(i);
      window.removeEventListener("ai-pause-changed", load);
    };
  }, [isPublic, load]);

  if (isPublic || !paused) return null;

  async function resume() {
    setBusy(true);
    const r = await fetch("/api/settings/general", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aiPausedAll: false }) });
    setBusy(false);
    if (r.ok) {
      setPaused(false);
      window.dispatchEvent(new Event("ai-pause-changed"));
    } else alert(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Action impossible.");
  }

  return (
    <div className="sticky top-0 z-30 flex items-center justify-center gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
      <Icon name="pause" size={16} />
      <span>
        <b>Toute l&apos;IA est en pause</b> : aucune réponse ni relance écrite par l&apos;IA ne part. Tes messages manuels et tes diffusions continuent.
      </span>
      <button onClick={resume} disabled={busy} className="rounded-lg bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700 disabled:opacity-60">
        Reprendre
      </button>
    </div>
  );
}

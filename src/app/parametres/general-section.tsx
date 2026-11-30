"use client";

import { useCallback, useEffect, useState } from "react";
import { ToggleRow } from "../agents/[id]/ui";
import { Icon } from "../icons";

type General = {
  aiPausedAll: boolean;
  quickRepliesShown: boolean;
  quietHours: { enabled: boolean; start: number; end: number };
  autoArchiveDays: number;
};
type QR = { label: string; text: string };

const ARCHIVE = [
  { v: 0, label: "Désactivé" },
  { v: 3, label: "Après 3 jours" },
  { v: 7, label: "Après 7 jours" },
  { v: 14, label: "Après 14 jours" },
  { v: 30, label: "Après 30 jours" },
  { v: 60, label: "Après 60 jours" },
  { v: 90, label: "Après 90 jours" },
];
function Chevron({ d }: { d: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);

function Card({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white">
      <div className="border-b border-zinc-100 px-6 py-4">
        <h3 className="font-semibold">{title}</h3>
        {text && <p className="mt-0.5 text-sm text-zinc-500">{text}</p>}
      </div>
      <div className="space-y-3 px-6 py-5">{children}</div>
    </section>
  );
}

/** Paramètres → Général : pause de toute l'IA, réponses rapides, heures calmes, archivage automatique. */
export function GeneralSection() {
  const [g, setG] = useState<General | null>(null);
  const [items, setItems] = useState<QR[]>([]);
  const [savedQr, setSavedQr] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      fetch("/api/settings/general", { cache: "no-store" }).then((r) => r.json() as Promise<General>),
      fetch("/api/quick-replies", { cache: "no-store" }).then((r) => r.json() as Promise<{ items: QR[] }>),
    ]).catch(() => [null, null] as const);
    if (a) setG(a);
    if (b) {
      setItems(b.items.map(({ label, text }) => ({ label, text })));
      setSavedQr(JSON.stringify(b.items.map(({ label, text }) => ({ label, text }))));
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  function saved(msg = "Enregistré") {
    setFlash(msg);
    setTimeout(() => setFlash(null), 1800);
  }

  // Chaque réglage s'enregistre dès qu'on le change.
  async function update(patch: Partial<General>) {
    if (!g) return;
    setError(null);
    const prev = g;
    setG({ ...g, ...patch });
    const r = await fetch("/api/settings/general", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    if (!r.ok) {
      setG(prev);
      setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Enregistrement impossible.");
      return;
    }
    setG((await r.json()) as General);
    if ("aiPausedAll" in patch) window.dispatchEvent(new Event("ai-pause-changed"));
    saved();
  }

  async function saveQr() {
    setError(null);
    const r = await fetch("/api/quick-replies", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }) });
    if (!r.ok) return setError("Enregistrement impossible.");
    const d = (await r.json()) as { items: QR[] };
    const clean = d.items.map(({ label, text }) => ({ label, text }));
    setItems(clean);
    setSavedQr(JSON.stringify(clean));
    saved("Réponses rapides enregistrées");
  }

  if (!g) return <p className="text-sm text-zinc-400">Chargement…</p>;
  const qrDirty = JSON.stringify(items) !== savedQr;

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">Général</h2>
          <p className="mt-1 text-sm text-zinc-500">Réglages valables pour tout l&apos;espace de travail. Chaque changement est enregistré tout de suite.</p>
        </div>
        {flash && (
          <span className="flex items-center gap-1 text-sm font-medium text-emerald-600">
            <Icon name="check" size={16} />
            {flash}
          </span>
        )}
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <section className={`rounded-2xl border px-6 py-5 ${g.aiPausedAll ? "border-amber-300 bg-amber-50" : "border-zinc-200 bg-white"}`}>
        <div className="flex items-start justify-between gap-6">
          <div className="flex gap-3">
            <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${g.aiPausedAll ? "bg-amber-100 text-amber-700" : "bg-blue-50 text-blue-600"}`}>
              <Icon name="pause" size={20} />
            </span>
            <div>
              <p className="font-semibold">Mettre en pause tous les messages de l&apos;IA</p>
              <p className="mt-0.5 text-sm text-zinc-500">
                Interrupteur d&apos;urgence : plus aucune réponse, relance, réponse aux commentaires ni message de bienvenue écrit par l&apos;IA, sur tous les canaux. Les messages arrivent toujours dans Discussions et tu peux répondre à la main.
              </p>
            </div>
          </div>
          <button
            role="switch"
            aria-checked={g.aiPausedAll}
            aria-label="Mettre en pause tous les messages de l'IA"
            onClick={() => update({ aiPausedAll: !g.aiPausedAll })}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${g.aiPausedAll ? "bg-amber-500" : "bg-zinc-300"}`}
          >
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${g.aiPausedAll ? "left-5.5" : "left-0.5"}`} />
          </button>
        </div>
      </section>

      <Card title="Réponses rapides" text="Des messages tout prêts, en un clic au-dessus de la zone de message.">
        <ToggleRow
          title="Afficher les réponses rapides dans les discussions"
          description="Ajoute une ligne de boutons au-dessus de la zone de message. Un clic remplit la zone : tu relis, tu modifies si besoin, puis tu envoies."
          checked={g.quickRepliesShown}
          onChange={(v) => update({ quickRepliesShown: v })}
        />
        <div className="space-y-2">
          {items.length === 0 && <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-6 text-center text-sm text-zinc-400">Aucune réponse rapide pour l&apos;instant.</p>}
          {items.map((it, i) => (
            <div key={i} className="flex gap-2 rounded-xl border border-zinc-200 p-3">
              <div className="flex-1 space-y-2">
                <input
                  value={it.label}
                  maxLength={40}
                  onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                  placeholder="Nom du bouton (ex. Horaires)"
                  className="w-full rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium"
                />
                <textarea
                  value={it.text}
                  maxLength={2000}
                  rows={2}
                  onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                  placeholder="Texte du message"
                  className="w-full resize-y rounded-lg border border-zinc-200 px-3 py-1.5 text-sm"
                />
              </div>
              <div className="flex flex-col gap-1">
                <button
                  disabled={i === 0}
                  onClick={() => setItems(items.map((x, j) => (j === i - 1 ? items[i] : j === i ? items[i - 1] : x)))}
                  title="Monter"
                  className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-30"
                >
                  <Chevron d="M6 15l6-6 6 6" />
                </button>
                <button
                  disabled={i === items.length - 1}
                  onClick={() => setItems(items.map((x, j) => (j === i + 1 ? items[i] : j === i ? items[i + 1] : x)))}
                  title="Descendre"
                  className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-30"
                >
                  <Chevron d="M6 9l6 6 6-6" />
                </button>
                <button onClick={() => setItems(items.filter((_, j) => j !== i))} title="Supprimer" className="rounded-md p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600">
                  <Icon name="trash" size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={() => setItems([...items, { label: "", text: "" }])}
            disabled={items.length >= 30}
            className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            <Icon name="plus" size={14} className="mr-1 inline-block align-[-2px]" />
            Ajouter une réponse
          </button>
          {qrDirty && (
            <div className="flex gap-2">
              <button onClick={() => setItems(JSON.parse(savedQr || "[]") as QR[])} className="rounded-lg px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100">
                Annuler
              </button>
              <button onClick={saveQr} className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700">
                Enregistrer
              </button>
            </div>
          )}
        </div>
      </Card>

      <Card title="Relances" text="Les relances automatiques réglées dans chaque agent (onglet Suivis).">
        <ToggleRow
          title="Respecter les heures calmes"
          description="Aucune relance automatique pendant la nuit (heure de Paris). Elles partent le matin, à la fin de la plage."
          checked={g.quietHours.enabled}
          onChange={(v) => update({ quietHours: { ...g.quietHours, enabled: v } })}
        />
        {g.quietHours.enabled && (
          <div className="flex flex-wrap items-center gap-2 px-1 text-sm text-zinc-600">
            Pas de relance entre
            <select value={g.quietHours.start} onChange={(e) => update({ quietHours: { ...g.quietHours, start: Number(e.target.value) } })} className="rounded-lg border border-zinc-200 px-2 py-1">
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {h} h
                </option>
              ))}
            </select>
            et
            <select value={g.quietHours.end} onChange={(e) => update({ quietHours: { ...g.quietHours, end: Number(e.target.value) } })} className="rounded-lg border border-zinc-200 px-2 py-1">
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {h} h
                </option>
              ))}
            </select>
            <span className="text-xs text-zinc-400">(recommandé : 20 h → 8 h)</span>
          </div>
        )}
      </Card>

      <Card title="Archivage automatique" text="Range les conversations restées sans activité pour garder une boîte de réception propre.">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="max-w-md text-sm text-zinc-600">
            Archive les discussions sans nouveau message depuis la durée choisie. Rien n&apos;est supprimé : dès que le contact réécrit, la discussion revient dans la boîte de réception.
          </p>
          <label className="text-sm">
            <span className="block text-xs font-semibold tracking-wide text-zinc-500 uppercase">Archiver</span>
            <select value={g.autoArchiveDays} onChange={(e) => update({ autoArchiveDays: Number(e.target.value) })} className="mt-1 rounded-lg border border-zinc-200 px-3 py-1.5">
              {ARCHIVE.map((a) => (
                <option key={a.v} value={a.v}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </Card>
    </div>
  );
}

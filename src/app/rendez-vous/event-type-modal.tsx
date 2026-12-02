"use client";

import { useState } from "react";
import { ToggleRow } from "../agents/[id]/ui";
import { Icon } from "../icons";

export type Range = [string, string];
export type EventType = {
  id: number;
  name: string;
  description: string;
  color: string;
  calendar: string;
  meeting: "in_person" | "meet" | "link" | "phone";
  location: string;
  duration: number;
  notice: number;
  horizon: number;
  bufferBefore: number;
  bufferAfter: number;
  capacity: number;
  weekly: Record<string, Range[]>;
  overrides: Record<string, Range[]>;
  offerOnly: boolean;
  emailContact: boolean;
  reminders: boolean;
  publicPage: boolean;
  slug: string;
  active: boolean;
};

export const COLORS: Record<string, { dot: string; soft: string; text: string }> = {
  blue: { dot: "bg-blue-500", soft: "bg-blue-50 border-blue-200", text: "text-blue-700" },
  emerald: { dot: "bg-emerald-500", soft: "bg-emerald-50 border-emerald-200", text: "text-emerald-700" },
  amber: { dot: "bg-amber-500", soft: "bg-amber-50 border-amber-200", text: "text-amber-800" },
  rose: { dot: "bg-rose-500", soft: "bg-rose-50 border-rose-200", text: "text-rose-700" },
  violet: { dot: "bg-violet-500", soft: "bg-violet-50 border-violet-200", text: "text-violet-700" },
  zinc: { dot: "bg-zinc-400", soft: "bg-zinc-50 border-zinc-200", text: "text-zinc-700" },
};
export const colorOf = (c: string) => COLORS[c] ?? COLORS.blue;

export const MEETINGS = [
  { id: "in_person", label: "En personne", place: "Adresse (ex. 12 rue de la Paix, Paris)" },
  { id: "meet", label: "Google Meet", place: "Lien Google Meet (facultatif)" },
  { id: "link", label: "Lien personnalisé", place: "Lien de la visio (Zoom, Teams…)" },
  { id: "phone", label: "Appel téléphonique", place: "Précision (ex. nous vous appelons)" },
] as const;

const DAYS = [
  ["1", "Lundi"],
  ["2", "Mardi"],
  ["3", "Mercredi"],
  ["4", "Jeudi"],
  ["5", "Vendredi"],
  ["6", "Samedi"],
  ["0", "Dimanche"],
] as const;

const DURATIONS = [15, 20, 30, 45, 60, 90, 120];
const NOTICES = [
  [0, "Aucun"],
  [30, "30 minutes"],
  [60, "1 heure"],
  [120, "2 heures"],
  [240, "4 heures"],
  [720, "12 heures"],
  [1440, "1 jour"],
  [2880, "2 jours"],
] as const;
const BUFFERS = [
  [0, "Aucun tampon"],
  [5, "5 min"],
  [10, "10 min"],
  [15, "15 min"],
  [30, "30 min"],
  [60, "1 heure"],
] as const;

export const NEW_TYPE: Omit<EventType, "id" | "slug"> = {
  name: "",
  description: "",
  color: "blue",
  calendar: "",
  meeting: "in_person",
  location: "",
  duration: 30,
  notice: 240,
  horizon: 28,
  bufferBefore: 0,
  bufferAfter: 0,
  capacity: 1,
  weekly: { "1": [["09:00", "17:00"]], "2": [["09:00", "17:00"]], "3": [["09:00", "17:00"]], "4": [["09:00", "17:00"]], "5": [["09:00", "17:00"]], "6": [], "0": [] },
  overrides: {},
  offerOnly: false,
  emailContact: true,
  reminders: true,
  publicPage: false,
  active: true,
};

const input = "w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-blue-400";
const label = "block text-xs font-semibold tracking-wide text-zinc-500 uppercase";

function Ranges({ value, onChange }: { value: Range[]; onChange: (v: Range[]) => void }) {
  if (!value.length) {
    return (
      <button onClick={() => onChange([["09:00", "17:00"]])} className="text-sm text-zinc-400 hover:text-blue-600">
        Indisponible · <span className="underline">ajouter des horaires</span>
      </button>
    );
  }
  return (
    <div className="space-y-1.5">
      {value.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          <input type="time" value={r[0]} onChange={(e) => onChange(value.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} className="rounded-lg border border-zinc-200 px-2 py-1 text-sm" />
          <span className="text-zinc-400">–</span>
          <input type="time" value={r[1]} onChange={(e) => onChange(value.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} className="rounded-lg border border-zinc-200 px-2 py-1 text-sm" />
          <button onClick={() => onChange(value.filter((_, j) => j !== i))} title="Retirer" className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600">
            <Icon name="trash" size={14} />
          </button>
          {i === value.length - 1 && value.length < 4 && (
            <button onClick={() => onChange([...value, [r[1] < "20:00" ? r[1] : "18:00", "20:00"]])} title="Ajouter une plage" className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-blue-600">
              <Icon name="plus" size={14} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function EventTypeModal({ initial, onClose, onSaved }: { initial: EventType | null; onClose: () => void; onSaved: () => void }) {
  const [t, setT] = useState<Omit<EventType, "id" | "slug">>(initial ?? NEW_TYPE);
  const [tab, setTab] = useState<"weekly" | "dates">("weekly");
  const [newDate, setNewDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<EventType>) => setT((x) => ({ ...x, ...patch }));
  const meeting = MEETINGS.find((m) => m.id === t.meeting)!;

  async function save() {
    setSaving(true);
    setError(null);
    const r = await fetch(initial ? `/api/event-types/${initial.id}` : "/api/event-types", {
      method: initial ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(t),
    });
    const res = (await r.json().catch(() => ({}))) as { error?: string };
    setSaving(false);
    if (!r.ok) return setError(res.error ?? "Enregistrement impossible.");
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-lg bg-white shadow-[0_0_20px_rgba(0,0,0,0.1)]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b border-zinc-200 px-6 py-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <Icon name="calendar" size={18} />
          </span>
          <div className="flex-1">
            <h2 className="font-semibold">{initial ? "Modifier le type d'événement" : "Nouveau type d'événement"}</h2>
            <p className="text-sm text-zinc-500">Un rendez-vous réservable que ton agent IA peut proposer.</p>
          </div>
          <button onClick={onClose} aria-label="Fermer" className="text-zinc-400 hover:text-zinc-700">
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
          <section className="space-y-3">
            <p className="text-sm font-semibold">Détails</p>
            <label className="block">
              <span className={label}>Nom de l&apos;événement *</span>
              <input value={t.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} placeholder="Ex. Consultation de 30 min" className={`${input} mt-1.5`} />
            </label>
            <label className="block">
              <span className={label}>Description pour l&apos;IA et le client</span>
              <textarea
                value={t.description}
                maxLength={600}
                rows={2}
                onChange={(e) => set({ description: e.target.value })}
                placeholder="Ex. Premier échange pour comprendre ton besoin. Gratuit et sans engagement."
                className={`${input} mt-1.5 resize-y`}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className={label}>Type de réunion</span>
                <select value={t.meeting} onChange={(e) => set({ meeting: e.target.value as EventType["meeting"] })} className={`${input} mt-1.5`}>
                  {MEETINGS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={label}>{t.meeting === "in_person" ? "Lieu" : "Précision"}</span>
                <input value={t.location} maxLength={300} onChange={(e) => set({ location: e.target.value })} placeholder={meeting.place} className={`${input} mt-1.5`} />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className={label}>Calendrier partagé</span>
                <input value={t.calendar} maxLength={60} onChange={(e) => set({ calendar: e.target.value })} placeholder="Facultatif, ex. Accueil" className={`${input} mt-1.5`} />
                <span className="mt-1 block text-xs text-zinc-500">Les types qui portent le même nom ne se chevauchent jamais.</span>
              </label>
              <div>
                <span className={label}>Couleur</span>
                <div className="mt-2.5 flex gap-2">
                  {Object.keys(COLORS).map((c) => (
                    <button
                      key={c}
                      onClick={() => set({ color: c })}
                      aria-label={`Couleur ${c}`}
                      className={`size-7 rounded-full ${COLORS[c].dot} ${t.color === c ? "ring-2 ring-zinc-900 ring-offset-2" : ""}`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <p className="text-sm font-semibold">Créneau</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block">
                <span className={label}>Durée</span>
                <select value={t.duration} onChange={(e) => set({ duration: Number(e.target.value) })} className={`${input} mt-1.5`}>
                  {(DURATIONS.includes(t.duration) ? DURATIONS : [...DURATIONS, t.duration].sort((a, b) => a - b)).map((d) => (
                    <option key={d} value={d}>
                      {d < 60 ? `${d} minutes` : `${d / 60} h`}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={label}>Préavis</span>
                <select value={t.notice} onChange={(e) => set({ notice: Number(e.target.value) })} className={`${input} mt-1.5`}>
                  {NOTICES.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={label}>Réservable à l&apos;avance</span>
                <div className="mt-1.5 flex items-center gap-2">
                  <input type="number" min={1} max={365} value={t.horizon} onChange={(e) => set({ horizon: Number(e.target.value) })} className={input} />
                  <span className="text-sm text-zinc-500">jours</span>
                </div>
              </label>
              <label className="block">
                <span className={label}>Tampon avant</span>
                <select value={t.bufferBefore} onChange={(e) => set({ bufferBefore: Number(e.target.value) })} className={`${input} mt-1.5`}>
                  {BUFFERS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={label}>Tampon après</span>
                <select value={t.bufferAfter} onChange={(e) => set({ bufferAfter: Number(e.target.value) })} className={`${input} mt-1.5`}>
                  {BUFFERS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={label}>Places par créneau</span>
                <input type="number" min={1} max={100} value={t.capacity} onChange={(e) => set({ capacity: Number(e.target.value) })} className={`${input} mt-1.5`} />
              </label>
            </div>
            <p className="text-xs text-zinc-500">Plusieurs places par créneau : pour des places identiques aux mêmes horaires (ex. 8 places dans un atelier).</p>
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">Horaires de réservation</p>
              <div className="flex rounded-lg border border-zinc-200 p-0.5 text-sm">
                {(
                  [
                    ["weekly", "Horaires hebdomadaires"],
                    ["dates", "Dates spécifiques"],
                  ] as const
                ).map(([id, l]) => (
                  <button key={id} onClick={() => setTab(id)} className={`rounded-md px-3 py-1 ${tab === id ? "bg-blue-600 text-white" : "text-zinc-600 hover:bg-zinc-50"}`}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {tab === "weekly" ? (
              <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
                {DAYS.map(([k, l]) => (
                  <div key={k} className="flex items-start gap-4 px-4 py-2.5">
                    <span className="w-24 pt-1 text-sm font-medium">{l}</span>
                    <Ranges value={t.weekly[k] ?? []} onChange={(v) => set({ weekly: { ...t.weekly, [k]: v } })} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-zinc-500">Une date ajoutée ici remplace les horaires de la semaine (jour férié, congés, horaires exceptionnels).</p>
                {Object.keys(t.overrides)
                  .sort()
                  .map((d) => (
                    <div key={d} className="flex items-start gap-4 rounded-xl border border-zinc-200 px-4 py-2.5">
                      <span className="w-40 pt-1 text-sm font-medium first-letter:uppercase">{new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</span>
                      <div className="flex-1">
                        <Ranges value={t.overrides[d]} onChange={(v) => set({ overrides: { ...t.overrides, [d]: v } })} />
                        {!t.overrides[d].length && <p className="mt-1 text-xs text-zinc-400">Fermé ce jour-là.</p>}
                      </div>
                      <button
                        onClick={() => {
                          const o = { ...t.overrides };
                          delete o[d];
                          set({ overrides: o });
                        }}
                        className="text-xs text-zinc-400 hover:text-red-600"
                      >
                        Retirer
                      </button>
                    </div>
                  ))}
                <div className="flex gap-2">
                  <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm" />
                  <button
                    disabled={!newDate || newDate in t.overrides}
                    onClick={() => {
                      set({ overrides: { ...t.overrides, [newDate]: [] } });
                      setNewDate("");
                    }}
                    className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40"
                  >
                    Ajouter cette date (fermée)
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="space-y-2">
            <p className="text-sm font-semibold">Notifications et réservation</p>
            <ToggleRow title="Envoyer un e-mail de confirmation au contact" description="Quand on connaît son adresse e-mail." checked={t.emailContact} onChange={(v) => set({ emailContact: v })} />
            <ToggleRow title="Rappels WhatsApp" description="Un rappel la veille et un autre 1 heure avant le rendez-vous (contacts WhatsApp)." checked={t.reminders} onChange={(v) => set({ reminders: v })} />
            <ToggleRow
              title="Proposer uniquement des créneaux, ne pas réserver"
              description="Le rendez-vous est enregistré « en attente » : tu le confirmes toi-même (par exemple après paiement)."
              checked={t.offerOnly}
              onChange={(v) => set({ offerOnly: v })}
            />
            <ToggleRow
              title="Page de réservation partageable"
              description="Une page publique, sans compte, où tes clients choisissent un créneau. Tu peux mettre le lien dans ta bio Instagram ou sur ton site."
              checked={t.publicPage}
              onChange={(v) => set({ publicPage: v })}
            />
            <ToggleRow title="Type actif" description="Désactivé : l'IA et la page publique ne le proposent plus." checked={t.active} onChange={(v) => set({ active: v })} />
          </section>
        </div>

        {error && <p className="mx-6 mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-zinc-200 px-6 py-3">
          <button onClick={onClose} className="rounded-md bg-[#6f6f6f] px-4 py-2 text-sm text-white hover:bg-[#5a5d61]">
            Annuler
          </button>
          <button onClick={save} disabled={saving} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60">
            {initial ? "Enregistrer" : "Créer l'événement"}
          </button>
        </div>
      </div>
    </div>
  );
}

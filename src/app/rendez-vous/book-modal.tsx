"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "../icons";
import type { EventType } from "./event-type-modal";

type Slot = { start: number; day: string; time: string };
export type Contact = { jid: string; name: string; phone: string | null; channel: string };
export type Appt = { id: number; typeId: number; name: string; startAt: number };

const input = "w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-blue-400";
const label = "block text-xs font-semibold tracking-wide text-zinc-500 uppercase";

function todayParis() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(Date.now());
}
function shift(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** Choix d'un créneau libre : 7 jours affichés, navigation semaine par semaine. */
export function SlotPicker({ typeId, ignore, value, onChange }: { typeId: number; ignore?: number; value: number | null; onChange: (s: number) => void }) {
  const [from, setFrom] = useState(todayParis);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [day, setDay] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      setSlots(null);
      fetch(`/api/appointments/slots?typeId=${typeId}&from=${from}&days=7${ignore ? `&ignore=${ignore}` : ""}`, { cache: "no-store" })
        .then((r) => r.json())
        .then((d: { slots?: Slot[] }) => {
          if (!alive) return;
          setSlots(d.slots ?? []);
          setDay((cur) => (cur && d.slots?.some((s) => s.day === cur) ? cur : (d.slots?.[0]?.day ?? null)));
        })
        .catch(() => alive && setSlots([]));
    }, 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [typeId, from, ignore]);

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => shift(from, i)), [from]);
  const count = (d: string) => slots?.filter((s) => s.day === d).length ?? 0;

  return (
    <div className="rounded-xl border border-zinc-200 p-3">
      <div className="flex items-center gap-1">
        <button disabled={from <= todayParis()} onClick={() => setFrom(shift(from, -7))} className="rounded px-2 py-1 text-lg leading-none text-zinc-500 hover:bg-zinc-100 disabled:opacity-30" aria-label="Semaine précédente">
          ‹
        </button>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {days.map((d) => (
            <button
              key={d}
              disabled={!count(d)}
              onClick={() => setDay(d)}
              className={`rounded-lg px-1 py-1.5 text-center text-xs ${day === d ? "bg-blue-600 text-white" : count(d) ? "bg-zinc-50 text-zinc-700 hover:bg-blue-50" : "text-zinc-300"}`}
            >
              <span className="block first-letter:uppercase">{dayLabel(d).split(" ")[0]}</span>
              <span className="block text-sm font-semibold">{dayLabel(d).split(" ")[1]}</span>
            </button>
          ))}
        </div>
        <button onClick={() => setFrom(shift(from, 7))} className="rounded px-2 py-1 text-lg leading-none text-zinc-500 hover:bg-zinc-100" aria-label="Semaine suivante">
          ›
        </button>
      </div>
      <div className="mt-3 flex min-h-12 flex-wrap gap-1.5">
        {slots === null ? (
          <p className="text-sm text-zinc-400">Chargement des créneaux…</p>
        ) : !slots.length ? (
          <p className="text-sm text-zinc-400">Aucun créneau libre cette semaine.</p>
        ) : (
          slots
            .filter((s) => s.day === day)
            .map((s) => (
              <button
                key={s.start}
                onClick={() => onChange(s.start)}
                className={`rounded-lg border px-3 py-1.5 text-sm tabular-nums ${value === s.start ? "border-blue-600 bg-blue-600 font-semibold text-white" : "border-zinc-200 hover:border-blue-300 hover:bg-blue-50"}`}
              >
                {s.time}
              </button>
            ))
        )}
      </div>
    </div>
  );
}

/** Prendre un rendez-vous à la main, ou déplacer un rendez-vous existant. */
export function BookModal({ types, contacts, appt, onClose, onDone }: { types: EventType[]; contacts: Contact[]; appt?: Appt; onClose: () => void; onDone: () => void }) {
  const active = types.filter((t) => t.active || t.id === appt?.typeId);
  const [typeId, setTypeId] = useState<number>(appt?.typeId ?? active[0]?.id ?? 0);
  const [start, setStart] = useState<number | null>(null);
  const [mode, setMode] = useState<"contact" | "new">("contact");
  const [search, setSearch] = useState("");
  const [jid, setJid] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [force, setForce] = useState(false);
  const [forceDate, setForceDate] = useState(todayParis());
  const [forceTime, setForceTime] = useState("10:00");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const found = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (q ? contacts.filter((c) => c.name.toLowerCase().includes(q) || (c.phone ?? "").includes(q.replace(/\D/g, "") || "§")) : contacts).slice(0, 8);
  }, [search, contacts]);
  const picked = contacts.find((c) => c.jid === jid);

  async function submit() {
    setError(null);
    let startAt = start;
    if (force) {
      // Heure de Paris saisie à la main → horodatage (le serveur valide le reste).
      const [y, m, d] = forceDate.split("-").map(Number);
      const [h, min] = forceTime.split(":").map(Number);
      const guess = Date.UTC(y, m - 1, d, h, min);
      const paris = new Date(new Date(guess).toLocaleString("en-US", { timeZone: "Europe/Paris" })).getTime();
      const utc = new Date(new Date(guess).toLocaleString("en-US", { timeZone: "UTC" })).getTime();
      startAt = guess - (paris - utc);
    }
    if (!startAt) return setError("Choisis un créneau.");
    setSaving(true);
    const r = appt
      ? await fetch(`/api/appointments/${appt.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ startAt, force }) })
      : await fetch("/api/appointments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ typeId, startAt, force, notes, ...(mode === "contact" ? { jid } : { name, phone, email }) }),
        });
    const res = (await r.json().catch(() => ({}))) as { error?: string };
    setSaving(false);
    if (!r.ok) return setError(res.error ?? "Enregistrement impossible.");
    onDone();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col rounded-lg bg-white shadow-[0_0_20px_rgba(0,0,0,0.1)]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b border-zinc-200 px-6 py-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <Icon name="calendar" size={18} />
          </span>
          <div className="flex-1">
            <h2 className="font-semibold">{appt ? `Déplacer le rendez-vous de ${appt.name}` : "Prendre rendez-vous"}</h2>
            <p className="text-sm text-zinc-500">{appt ? "Choisis un nouveau créneau : les rappels repartent sur la nouvelle date." : "Réserve un créneau pour un contact."}</p>
          </div>
          <button onClick={onClose} aria-label="Fermer" className="text-zinc-400 hover:text-zinc-700">
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {!active.length ? (
            <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-6 text-center text-sm text-zinc-500">Crée d&apos;abord un type d&apos;événement (onglet « Types d&apos;événements »).</p>
          ) : (
            <>
              {!appt && (
                <label className="block">
                  <span className={label}>Type d&apos;événement</span>
                  <select
                    value={typeId}
                    onChange={(e) => {
                      setTypeId(Number(e.target.value));
                      setStart(null);
                    }}
                    className={`${input} mt-1.5`}
                  >
                    {active.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} · {t.duration} min
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {!appt && (
                <div>
                  <div className="flex items-center justify-between">
                    <span className={label}>Contact</span>
                    <div className="flex rounded-lg border border-zinc-200 p-0.5 text-xs">
                      {(
                        [
                          ["contact", "Contact existant"],
                          ["new", "Nouveau"],
                        ] as const
                      ).map(([id, l]) => (
                        <button key={id} onClick={() => setMode(id)} className={`rounded-md px-2.5 py-1 ${mode === id ? "bg-blue-600 text-white" : "text-zinc-600"}`}>
                          {l}
                        </button>
                      ))}
                    </div>
                  </div>
                  {mode === "contact" ? (
                    picked ? (
                      <div className="mt-1.5 flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm">
                        <span className="font-medium">{picked.name}</span>
                        <button onClick={() => setJid(null)} className="text-xs text-blue-700 underline">
                          Changer
                        </button>
                      </div>
                    ) : (
                      <div className="mt-1.5">
                        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un nom ou un numéro…" className={input} />
                        <ul className="mt-1 max-h-44 overflow-y-auto rounded-lg border border-zinc-200">
                          {found.map((c) => (
                            <li key={c.jid}>
                              <button onClick={() => setJid(c.jid)} className="flex w-full items-center justify-between px-3 py-1.5 text-left text-sm hover:bg-zinc-50">
                                <span>{c.name}</span>
                                <span className="text-xs text-zinc-400">{c.channel === "whatsapp" ? "WhatsApp" : c.channel === "instagram" ? "Instagram" : "Site web"}</span>
                              </button>
                            </li>
                          ))}
                          {!found.length && <li className="px-3 py-2 text-sm text-zinc-400">Aucun contact trouvé.</li>}
                        </ul>
                      </div>
                    )
                  ) : (
                    <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
                      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom *" className={input} />
                      <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Téléphone" className={input} />
                      <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail" className={input} />
                    </div>
                  )}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between">
                  <span className={label}>Créneau</span>
                  <label className="flex items-center gap-1.5 text-xs text-zinc-500">
                    <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />
                    Hors créneaux (heure libre)
                  </label>
                </div>
                <div className="mt-1.5">
                  {force ? (
                    <div className="flex gap-2">
                      <input type="date" value={forceDate} onChange={(e) => setForceDate(e.target.value)} className={input} />
                      <input type="time" value={forceTime} onChange={(e) => setForceTime(e.target.value)} className={input} />
                    </div>
                  ) : (
                    <SlotPicker key={typeId} typeId={typeId} ignore={appt?.id} value={start} onChange={setStart} />
                  )}
                </div>
              </div>

              {!appt && (
                <label className="block">
                  <span className={label}>Note interne</span>
                  <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={1000} className={`${input} mt-1.5 resize-y`} />
                </label>
              )}
            </>
          )}
        </div>

        {error && <p className="mx-6 mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-zinc-200 px-6 py-3">
          <button onClick={onClose} className="rounded-md bg-[#6f6f6f] px-4 py-2 text-sm text-white hover:bg-[#5a5d61]">
            Annuler
          </button>
          <button
            onClick={submit}
            disabled={saving || !active.length || (!appt && mode === "contact" && !jid) || (!appt && mode === "new" && !name.trim())}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {appt ? "Déplacer" : "Réserver"}
          </button>
        </div>
      </div>
    </div>
  );
}

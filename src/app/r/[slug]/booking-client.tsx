"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";

type Info = { name: string; description: string; duration: number; meeting: string; location: string; offerOnly: boolean; horizon: number };
type Slot = { start: number; day: string; time: string };

function shift(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const dayName = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { ...o, timeZone: "UTC" });

/** Page publique de réservation : coordonnées, puis choix du jour et de l'heure. */
export function BookingClient({ slug }: { slug: string }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [missing, setMissing] = useState(false);
  const [today, setToday] = useState("");
  const [from, setFrom] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [step, setStep] = useState<"who" | "when" | "done">("who");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [day, setDay] = useState<string | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ status: string; startAt: number } | null>(null);

  const load = useCallback(
    async (f: string | null) => {
      setSlots(null);
      const r = await fetch(`/api/public/booking/${slug}${f ? `?from=${f}` : ""}`, { cache: "no-store" }).catch(() => null);
      if (!r?.ok) return setMissing(true);
      const d = (await r.json()) as { type: Info; slots: Slot[]; today: string };
      setInfo(d.type);
      setToday(d.today);
      setFrom(f ?? d.today);
      setSlots(d.slots);
      setDay((cur) => (cur && d.slots.some((s) => s.day === cur) ? cur : (d.slots[0]?.day ?? null)));
    },
    [slug],
  );
  useEffect(() => {
    const t = setTimeout(() => load(null), 0);
    return () => clearTimeout(t);
  }, [load]);

  const days = useMemo(() => (from ? Array.from({ length: 14 }, (_, i) => shift(from, i)) : []), [from]);
  const count = (d: string) => slots?.filter((s) => s.day === d).length ?? 0;

  async function book() {
    if (!start) return;
    setBusy(true);
    setError(null);
    const r = await fetch(`/api/public/booking/${slug}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, phone, email, startAt: start }) });
    const d = (await r.json().catch(() => ({}))) as { error?: string; status?: string; startAt?: number };
    setBusy(false);
    if (!r.ok) {
      setError(d.error ?? "Réservation impossible.");
      if (r.status === 400) void load(from);
      return;
    }
    setResult({ status: d.status!, startAt: d.startAt! });
    setStep("done");
  }

  if (missing) {
    return (
      <Shell>
        <p className="text-center font-semibold">Cette page de réservation n&apos;existe pas ou n&apos;est plus active.</p>
      </Shell>
    );
  }
  if (!info) {
    return (
      <Shell>
        <p className="text-center text-sm text-zinc-400">Chargement…</p>
      </Shell>
    );
  }

  return (
    <Shell>
      <h1 className="text-2xl font-bold">{info.name}</h1>
      <p className="mt-1 text-sm text-zinc-500">
        {info.duration} min · {info.meeting}
        {info.location ? ` · ${info.location}` : ""}
      </p>
      {info.description && <p className="mt-3 text-sm text-zinc-600">{info.description}</p>}
      <hr className="my-5 border-zinc-100" />

      {step === "who" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return setError("Indique ton nom.");
            if (!phone.trim() && !email.trim()) return setError("Indique ton téléphone ou ton e-mail.");
            setError(null);
            setStep("when");
          }}
          className="space-y-3"
        >
          <p className="font-semibold">Tes coordonnées</p>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom et prénom *" autoComplete="name" className="w-full rounded-xl border border-zinc-200 px-4 py-2.5 text-sm" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Téléphone (WhatsApp de préférence)" autoComplete="tel" inputMode="tel" className="w-full rounded-xl border border-zinc-200 px-4 py-2.5 text-sm" />
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail" type="email" autoComplete="email" className="w-full rounded-xl border border-zinc-200 px-4 py-2.5 text-sm" />
          <p className="text-xs text-zinc-400">Téléphone ou e-mail : au moins l&apos;un des deux, pour te confirmer le rendez-vous.</p>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button type="submit" className="w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white hover:bg-blue-700">
            Choisir un créneau
          </button>
        </form>
      )}

      {step === "when" && (
        <div>
          <div className="flex items-center justify-between">
            <p className="font-semibold">Choisis un créneau</p>
            <div className="flex gap-1">
              <button disabled={!from || from <= today} onClick={() => load(shift(from!, -14))} className="rounded-lg border border-zinc-200 px-2.5 py-1 disabled:opacity-30" aria-label="Plus tôt">
                ‹
              </button>
              <button disabled={!from || shift(from, 14) > shift(today, info.horizon)} onClick={() => load(shift(from!, 14))} className="rounded-lg border border-zinc-200 px-2.5 py-1 disabled:opacity-30" aria-label="Plus tard">
                ›
              </button>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-7 gap-1.5">
            {days.map((d) => (
              <button
                key={d}
                disabled={!count(d)}
                onClick={() => {
                  setDay(d);
                  setStart(null);
                }}
                className={`rounded-xl py-2 text-center text-xs ${day === d ? "bg-blue-600 text-white" : count(d) ? "bg-blue-50 text-blue-800 hover:bg-blue-100" : "text-zinc-300"}`}
              >
                <span className="block first-letter:uppercase">{dayName(d, { weekday: "short" })}</span>
                <span className="block text-base font-semibold">{dayName(d, { day: "numeric" })}</span>
              </button>
            ))}
          </div>
          {day && <p className="mt-4 text-sm font-medium first-letter:uppercase">{dayName(day, { weekday: "long", day: "numeric", month: "long" })}</p>}
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {slots === null ? (
              <p className="col-span-full text-sm text-zinc-400">Chargement…</p>
            ) : !slots.length ? (
              <p className="col-span-full text-sm text-zinc-500">Aucun créneau libre sur ces deux semaines.</p>
            ) : (
              slots
                .filter((s) => s.day === day)
                .map((s) => (
                  <button
                    key={s.start}
                    onClick={() => setStart(s.start)}
                    className={`rounded-xl border py-2 text-sm tabular-nums ${start === s.start ? "border-blue-600 bg-blue-600 font-semibold text-white" : "border-zinc-200 hover:border-blue-300"}`}
                  >
                    {s.time}
                  </button>
                ))
            )}
          </div>
          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          <div className="mt-5 flex gap-2">
            <button onClick={() => setStep("who")} className="rounded-xl border border-zinc-200 px-4 py-3 text-sm">
              Retour
            </button>
            <button onClick={book} disabled={!start || busy} className="flex-1 rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
              {busy ? "Réservation…" : info.offerOnly ? "Demander ce créneau" : "Confirmer le rendez-vous"}
            </button>
          </div>
        </div>
      )}

      {step === "done" && result && (
        <div className="text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-emerald-50 text-2xl text-emerald-600">✓</span>
          <p className="mt-3 text-lg font-semibold">{result.status === "pending" ? "Demande envoyée" : "Rendez-vous confirmé"}</p>
          <p className="mt-1 text-zinc-600 first-letter:uppercase">
            {new Date(result.startAt).toLocaleString("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}
          </p>
          <p className="mt-3 text-sm text-zinc-500">{result.status === "pending" ? "Nous te confirmons le créneau très vite." : "À bientôt ! Tu recevras une confirmation."}</p>
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-full items-start justify-center px-4 py-10 sm:items-center">
      <div className="w-full max-w-lg rounded-3xl border border-zinc-200 bg-white/95 p-6 shadow-xl backdrop-blur sm:p-8">
        {children}
        <p className="mt-8 flex items-center justify-center gap-1.5 text-xs text-zinc-400">
          Réservation propulsée par
          <Image src="/brand/logo.png" alt="Stark Marketing" width={52} height={24} className="h-4 w-auto" />
        </p>
      </div>
    </main>
  );
}

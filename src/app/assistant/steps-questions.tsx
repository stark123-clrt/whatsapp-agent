"use client";

import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import { MISSIONS, type Booking, type Day, type Mission, type OnboardingAnswers, type Sector, type Starter, type Volume } from "@/lib/onboarding-flow";
import { Toggle } from "../agents/[id]/ui";
import { Icon, type IconName } from "../icons";
import { GoogleCalendarCard } from "../rendez-vous/google-calendar-card";
import { ChoiceCard, StepTitle } from "./ui";
import type { StepProps } from "./wizard";

/** Étapes de questions de l'assistant : secteur, qui écrit en premier, mission, rendez-vous, agenda, disponibilités, contacts, canaux du jour. */

const inputClass =
  "h-[38px] w-full rounded-md border border-zinc-300 bg-white px-3 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-blue-600 disabled:bg-zinc-50 disabled:text-zinc-400";

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="mt-8 first:mt-0">
      <h2 className="text-sm font-medium text-zinc-900">{title}</h2>
      {hint && <p className="mt-1 text-sm text-zinc-500">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Bouton secondaire discret (« Ignorer pour le moment », « Passer »). */
function SkipButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm text-zinc-700 hover:border-blue-600 hover:text-blue-600"
    >
      {label}
    </button>
  );
}

// ---------- 1. Secteur ----------

const SECTORS: { id: Sector; icon: IconName; title: string; text: string }[] = [
  { id: "premium", icon: "star", title: "Services haut de gamme", text: "Coachs, cliniques, consultants, conciergeries." },
  { id: "realestate", icon: "building", title: "Immobilier", text: "Agences, promoteurs, gestion locative." },
  { id: "ecommerce", icon: "bag", title: "E-commerce", text: "Boutiques en ligne et marques de produits." },
  { id: "saas", icon: "code", title: "SaaS", text: "Logiciels et applications en ligne." },
  { id: "creators", icon: "camera", title: "Marques sur les réseaux sociaux", text: "Créateurs et marques qui vendent sur les réseaux." },
  { id: "education", icon: "book", title: "Enseignement", text: "Formations, écoles et cours en ligne." },
  { id: "agency", icon: "briefcase", title: "Agences", text: "Marketing, communication, création." },
  { id: "other", icon: "grid", title: "Autres", text: "Une autre activité de service." },
];

export function SectorStep({ state, set }: StepProps) {
  return (
    <>
      <StepTitle title="Dans quel secteur travailles-tu ?" subtitle="Ton agent adapte son vocabulaire et ses réponses à ton activité." />
      <div className="grid gap-3 sm:grid-cols-2">
        {SECTORS.map((s) => (
          <ChoiceCard key={s.id} icon={s.icon} title={s.title} text={s.text} active={state.answers.sector === s.id} onClick={() => set("sector", s.id)} />
        ))}
      </div>
    </>
  );
}

// ---------- 2. Qui écrit en premier ----------

const STARTERS: { id: Starter; icon: IconName; title: string; text: string }[] = [
  {
    id: "customer",
    icon: "chat",
    title: "Mon client m'écrit en premier",
    text: "Ton agent répond aux messages qui arrivent : questions, demandes de prix, prises de rendez-vous.",
  },
  {
    id: "me",
    icon: "megaphone",
    title: "J'écris à mon client en premier",
    text: "Ton agent engage la conversation : nouveaux prospects, anciens contacts, demandes d'avis.",
  },
];

export function StarterStep({ state, set }: StepProps) {
  return (
    <>
      <StepTitle title="Qui écrit en premier ?" subtitle="Ça détermine les missions que ton agent peut remplir." />
      <div className="grid gap-3 sm:grid-cols-2">
        {STARTERS.map((s) => (
          <ChoiceCard key={s.id} icon={s.icon} title={s.title} text={s.text} active={state.answers.starter === s.id} onClick={() => set("starter", s.id)} />
        ))}
      </div>
    </>
  );
}

// ---------- 3. Mission ----------

const MISSION_CARDS: { id: Mission; icon: IconName; title: string; text: string }[] = [
  { id: "support", icon: "lifebuoy", title: "Support client", text: "Répondre aux questions des clients et les aider, à toute heure." },
  { id: "comment_dm", icon: "instagram", title: "Commentaire vers DM", text: "Transformer un commentaire sous tes publications en conversation privée." },
  { id: "reactivation", icon: "users", title: "Réactivation de base de données", text: "Relancer les anciens contacts qui ne répondent plus." },
  { id: "lead_followup", icon: "chart", title: "Suivi de leads", text: "Relancer les nouveaux prospects jusqu'à leur réponse." },
  { id: "reviews", icon: "star", title: "Automatisation des avis", text: "Demander un avis aux clients satisfaits." },
];

const WRONG_STARTER: Record<Starter, string> = {
  me: "Il faut que tu écrives en premier : reviens en arrière et choisis « J'écris à mon client en premier ».",
  customer: "Il faut que ton client écrive en premier : reviens en arrière et choisis « Mon client m'écrit en premier ».",
};

export function MissionStep({ state, set }: StepProps) {
  const starter = state.answers.starter;
  // Les missions possibles d'abord, puis celles qui demandent l'autre réponse à l'étape précédente.
  const cards = [...MISSION_CARDS].sort((a, b) => Number(MISSIONS[a.id].starter !== starter) - Number(MISSIONS[b.id].starter !== starter));
  return (
    <>
      <StepTitle title="Quelle est la mission principale de ton agent ?" subtitle="Tu pourras lui confier d'autres tâches plus tard." />
      <div className="grid gap-3 sm:grid-cols-2">
        {cards.map((m) => {
          const need = MISSIONS[m.id].starter;
          const disabled = starter && need !== starter ? WRONG_STARTER[need] : MISSIONS[m.id].soon ? "Cette mission arrive bientôt dans Stark." : undefined;
          return (
            <ChoiceCard
              key={m.id}
              icon={m.icon}
              title={m.title}
              text={m.text}
              soon={MISSIONS[m.id].soon}
              disabled={disabled}
              active={state.answers.mission === m.id}
              onClick={() => set("mission", m.id)}
            />
          );
        })}
      </div>
    </>
  );
}

// ---------- 4. Rendez-vous ----------

const BOOKINGS: { id: Booking; icon: IconName; title: string; text: string }[] = [
  { id: "none", icon: "ban", title: "Aucune réservation", text: "Ton agent ne propose pas de rendez-vous." },
  { id: "link", icon: "link", title: "Lien de réservation externe", text: "Ton agent partage ton lien (Calendly, Cal.com…) quand c'est utile." },
  { id: "ai", icon: "calendar", title: "L'IA réserve pour moi", text: "Ton agent propose tes créneaux libres et réserve directement dans Stark." },
];

export function BookingStep({ state, set }: StepProps) {
  const { booking, bookingLink = "" } = state.answers;
  const link = bookingLink.trim();
  const looksWrong = link !== "" && !/^https?:\/\/\S+\.\S+/i.test(link);
  return (
    <>
      <StepTitle title="Comment gères-tu les rendez-vous ?" subtitle="Tu pourras changer ce choix plus tard dans les réglages de l'agent." />
      <div className="grid gap-3">
        {BOOKINGS.map((b) => (
          <ChoiceCard key={b.id} icon={b.icon} title={b.title} text={b.text} active={booking === b.id} onClick={() => set("booking", b.id)} />
        ))}
      </div>
      {booking === "link" && (
        <div className="mt-6">
          <label htmlFor="booking-link" className="text-sm font-medium text-zinc-900">
            Ton lien de réservation
          </label>
          <input
            id="booking-link"
            type="url"
            inputMode="url"
            autoFocus
            value={bookingLink}
            onChange={(e) => set("bookingLink", e.target.value)}
            placeholder="https://calendly.com/ton-nom"
            className={`mt-1.5 ${inputClass}`}
          />
          <p className={`mt-1.5 text-xs ${looksWrong ? "text-amber-700" : "text-zinc-500"}`}>
            {looksWrong ? "Vérifie le lien : il commence d'habitude par https://" : "Colle l'adresse complète de ta page de réservation."}
          </p>
        </div>
      )}
    </>
  );
}

// ---------- 5. Google Agenda ----------

const noop = () => {};

export function CalendarStep({ next }: StepProps) {
  return (
    <>
      <StepTitle
        title="Connecte ton Google Agenda"
        subtitle="Tes rendez-vous y apparaissent, et tes occupations Google bloquent les créneaux proposés par l'IA. La connexion s'ouvre dans un nouvel onglet : reviens ici une fois terminé."
      />
      <GoogleCalendarCard onChange={noop} newTab />
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <SkipButton label="Ignorer pour le moment" onClick={next} />
        <p className="text-sm text-zinc-500">Tu pourras le connecter plus tard depuis Rendez-vous.</p>
      </div>
    </>
  );
}

// ---------- 6. Disponibilités ----------

const TIMEZONES: [string, string][] = [
  ["Europe/Paris", "France (Paris)"],
  ["Europe/Brussels", "Belgique (Bruxelles)"],
  ["Europe/Luxembourg", "Luxembourg"],
  ["Europe/Zurich", "Suisse (Zurich)"],
  ["Europe/Monaco", "Monaco"],
  ["Europe/London", "Royaume-Uni (Londres)"],
  ["America/Montreal", "Québec (Montréal)"],
  ["America/Martinique", "Martinique"],
  ["America/Guadeloupe", "Guadeloupe"],
  ["America/Cayenne", "Guyane (Cayenne)"],
  ["Indian/Reunion", "La Réunion"],
  ["Indian/Mayotte", "Mayotte"],
  ["Pacific/Noumea", "Nouvelle-Calédonie (Nouméa)"],
  ["Pacific/Tahiti", "Polynésie française (Tahiti)"],
  ["Africa/Casablanca", "Maroc (Casablanca)"],
  ["Africa/Algiers", "Algérie (Alger)"],
  ["Africa/Tunis", "Tunisie (Tunis)"],
  ["Africa/Dakar", "Sénégal (Dakar)"],
  ["Africa/Abidjan", "Côte d'Ivoire (Abidjan)"],
  ["Africa/Douala", "Cameroun (Douala)"],
  ["Africa/Kinshasa", "RD Congo (Kinshasa)"],
];

const DEFAULT_TZ = "Europe/Paris";
const DAYS: [Day, string][] = [
  ["mon", "Lundi"],
  ["tue", "Mardi"],
  ["wed", "Mercredi"],
  ["thu", "Jeudi"],
  ["fri", "Vendredi"],
  ["sat", "Samedi"],
  ["sun", "Dimanche"],
];
type Days = NonNullable<OnboardingAnswers["days"]>;
const open = { on: true, start: "09:00", end: "18:00" };
const closed = { on: false, start: "09:00", end: "18:00" };
const DEFAULT_DAYS: Days = { mon: open, tue: open, wed: open, thu: open, fri: open, sat: closed, sun: closed };

export function AvailabilityStep({ state, set }: StepProps) {
  const { timezone } = state.answers;
  const days = state.answers.days ?? DEFAULT_DAYS;

  // Les valeurs par défaut sont écrites dans les réponses, pour que le lancement les retrouve.
  useEffect(() => {
    if (!state.answers.timezone) set("timezone", DEFAULT_TZ);
    if (!state.answers.days) set("days", DEFAULT_DAYS);
  }, [state.answers.timezone, state.answers.days, set]);

  const update = (d: Day, patch: Partial<Days[Day]>) => set("days", { ...days, [d]: { ...days[d], ...patch } });
  const zones = timezone && !TIMEZONES.some(([id]) => id === timezone) ? [[timezone, timezone] as [string, string], ...TIMEZONES] : TIMEZONES;
  const noneOpen = DAYS.every(([d]) => !days[d].on);

  return (
    <>
      <StepTitle title="Quand es-tu disponible ?" subtitle="Ton agent ne proposera des rendez-vous que sur ces horaires." />
      <Section title="Fuseau horaire">
        <select
          value={timezone ?? DEFAULT_TZ}
          onChange={(e) => set("timezone", e.target.value)}
          aria-label="Fuseau horaire"
          className={`${inputClass} sm:max-w-sm`}
        >
          {zones.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </Section>
      <Section title="Horaires de la semaine">
        <div className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white">
          {DAYS.map(([d, label]) => {
            const v = days[d];
            const bad = v.on && v.end <= v.start;
            return (
              <div key={d} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="flex w-36 items-center gap-3">
                    <Toggle checked={v.on} onChange={(on) => update(d, { on })} label={`${label} ouvert`} />
                    <span className={`text-sm font-medium ${v.on ? "text-zinc-900" : "text-zinc-400"}`}>{label}</span>
                  </div>
                  {v.on ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        value={v.start}
                        onChange={(e) => e.target.value && update(d, { start: e.target.value })}
                        aria-label={`${label}, début`}
                        className={`${inputClass} w-[7.5rem]`}
                      />
                      <span className="text-sm text-zinc-400">à</span>
                      <input
                        type="time"
                        value={v.end}
                        onChange={(e) => e.target.value && update(d, { end: e.target.value })}
                        aria-label={`${label}, fin`}
                        className={`${inputClass} w-[7.5rem]`}
                      />
                    </div>
                  ) : (
                    <span className="text-sm text-zinc-400">Fermé</span>
                  )}
                </div>
                {bad && <p className="mt-2 text-xs text-amber-700">L&apos;heure de fin doit être après l&apos;heure de début.</p>}
              </div>
            );
          })}
        </div>
        {noneOpen && <p className="mt-2 text-xs text-amber-700">Aucun jour ouvert : ton agent ne pourra proposer aucun créneau.</p>}
      </Section>
    </>
  );
}

// ---------- 7. Contacts ----------

export function ContactsStep({ state, next }: StepProps) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<{ name: string; phone: string }[]>([]);

  const add = async () => {
    if (busy) return;
    if (!phone.trim()) {
      setError("Indique le numéro avec l'indicatif du pays (ex. +33 6 12 34 56 78).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), phone: phone.trim() }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(d.error ?? "Le contact n'a pas pu être ajouté. Réessaie dans un instant.");
      setAdded((a) => [{ name: name.trim(), phone: phone.trim() }, ...a]);
      setName("");
      setPhone("");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Le contact n'a pas pu être ajouté. Réessaie dans un instant.");
    } finally {
      setBusy(false);
    }
  };

  // Entrée dans le formulaire ajoute le contact au lieu de passer à l'étape suivante.
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void add();
    }
  };

  const reactivation = state.answers.mission === "reactivation";
  return (
    <>
      <StepTitle
        title="Importe tes contacts"
        subtitle={
          reactivation
            ? "Ajoute les anciens contacts que ton agent va relancer. Tu les retrouveras dans Contacts."
            : "Tu reçois encore peu de messages : ajoute tes contacts pour que ton agent puisse leur écrire. Tu les retrouveras dans Contacts."
        }
      />

      <Section title="Ajouter un contact">
        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={onKey} placeholder="Nom" aria-label="Nom" className={inputClass} />
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onKeyDown={onKey}
              type="tel"
              inputMode="tel"
              placeholder="+33 6 12 34 56 78"
              aria-label="Numéro WhatsApp avec l'indicatif du pays"
              className={inputClass}
            />
            <button
              type="button"
              onClick={() => void add()}
              disabled={busy}
              className="flex h-[38px] items-center justify-center gap-1.5 rounded-md bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
            >
              <Icon name="plus" size={16} />
              {busy ? "Ajout…" : "Ajouter"}
            </button>
          </div>
          <p aria-live="polite" className={`mt-2 text-xs ${error ? "text-red-600" : "text-zinc-500"}`}>
            {error ?? "Le numéro avec l'indicatif du pays, comme sur WhatsApp."}
          </p>
          {added.length > 0 && (
            <ul className="mt-4 divide-y divide-zinc-100 border-t border-zinc-100">
              {added.map((c) => (
                <li key={c.phone} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600/10 text-blue-600">
                    <Icon name="user" size={16} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-zinc-900">{c.name || "Sans nom"}</span>
                  <span className="text-zinc-500 tabular-nums">{c.phone}</span>
                  <Icon name="check" size={16} className="text-blue-600" />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>

      <Section title="Importer une liste">
        <div className="flex items-center gap-3.5 rounded-lg border border-zinc-200 bg-zinc-50 p-4" aria-disabled="true">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-400">
            <Icon name="file" size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-medium text-zinc-400">Importer un fichier CSV</span>
              <span className="rounded-lg bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-500">Bientôt</span>
            </span>
            <span className="mt-0.5 block text-sm text-zinc-400">Ajoute toute ta liste de contacts en une fois.</span>
          </span>
        </div>
      </Section>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <SkipButton label="Passer" onClick={next} />
        <p className="text-sm text-zinc-500">Tu pourras ajouter tes contacts plus tard depuis Contacts.</p>
      </div>
    </>
  );
}

// ---------- 9. Où tes clients t'écrivent aujourd'hui ----------

/** Identifiants des canaux cochés (`channelsToday`) : l'étape « Connecter un canal » met d'abord en avant whatsapp, instagram et web. */
export const TODAY_CHANNELS: [string, string][] = [
  ["instagram", "Instagram"],
  ["whatsapp", "WhatsApp"],
  ["messenger", "Messenger"],
  ["sms", "SMS"],
  ["web", "Chat de site web"],
  ["email", "E-mail"],
  ["telegram", "Telegram"],
  ["other", "Autre"],
  ["none", "Aucun pour le moment"],
];

const VOLUMES: { id: Volume; icon: IconName; title: string; text: string }[] = [
  { id: "lt10", icon: "chat", title: "Moins de 10", text: "messages par semaine" },
  { id: "10to50", icon: "chart", title: "10 à 50", text: "messages par semaine" },
  { id: "gt50", icon: "rocket", title: "Plus de 50", text: "messages par semaine" },
];

/** Case à cocher en forme de tuile. C'est un bouton : Entrée la coche sans passer à l'étape suivante. */
function CheckTile({ label, text, checked, onClick }: { label: string; text?: string; checked: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onClick}
      className={`flex w-full items-start gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
        checked ? "border-blue-600 bg-blue-50" : "border-zinc-200 bg-white hover:border-blue-300"
      }`}
    >
      <span
        className={`mt-px flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border ${
          checked ? "border-blue-600 bg-blue-600 text-white" : "border-zinc-300 bg-white"
        }`}
      >
        {checked && <Icon name="check" size={13} />}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-zinc-900">{label}</span>
        {text && <span className="mt-0.5 block text-sm text-zinc-500">{text}</span>}
      </span>
    </button>
  );
}

/** Vérification douce : chiffres, espaces, points, tirets, parenthèses et un « + » en tête ; 8 à 15 chiffres. */
function phoneHint(v: string): string | null {
  const t = v.trim();
  if (!t) return null;
  const digits = t.replace(/\D/g, "").replace(/^00/, "");
  if (!/^\+?[\d\s.()-]+$/.test(t) || digits.length < 8 || digits.length > 15) {
    return "Ce numéro semble incomplet : indique-le avec l'indicatif du pays (ex. +33 6 12 34 56 78).";
  }
  return null;
}

export function TodayStep({ state, set }: StepProps) {
  const { channelsToday = [], volume, agency = false, alertPhone = "" } = state.answers;

  const toggle = (id: string) => {
    if (id === "none") return set("channelsToday", channelsToday.includes("none") ? [] : ["none"]);
    const rest = channelsToday.filter((c) => c !== "none");
    set("channelsToday", rest.includes(id) ? rest.filter((c) => c !== id) : [...rest, id]);
  };
  const hint = phoneHint(alertPhone);

  return (
    <>
      <StepTitle title="Où tes clients t'écrivent-ils aujourd'hui ?" subtitle="Ces réponses servent seulement à t'orienter dans les étapes suivantes." />

      <Section title="Tes canaux" hint="Coche tout ce qui s'applique.">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {TODAY_CHANNELS.map(([id, label]) => (
            <CheckTile key={id} label={label} checked={channelsToday.includes(id)} onClick={() => toggle(id)} />
          ))}
        </div>
      </Section>

      <Section title="Combien de messages reçois-tu par semaine ?">
        <div className="grid gap-3 sm:grid-cols-3">
          {VOLUMES.map((v) => (
            <ChoiceCard key={v.id} icon={v.icon} title={v.title} text={v.text} active={volume === v.id} onClick={() => set("volume", v.id)} />
          ))}
        </div>
      </Section>

      <Section title="Ton activité">
        <CheckTile
          label="Je suis une agence"
          text="Tu configures des agents IA pour tes propres clients."
          checked={agency}
          onClick={() => set("agency", !agency)}
        />
      </Section>

      <Section title="Numéro pour les alertes (facultatif)" hint="On te prévient sur WhatsApp quand un client veut parler à un humain.">
        <input
          type="tel"
          inputMode="tel"
          value={alertPhone}
          onChange={(e) => set("alertPhone", e.target.value || undefined)}
          placeholder="+33 6 12 34 56 78"
          aria-label="Numéro WhatsApp pour les alertes"
          aria-describedby={hint ? "alert-phone-hint" : undefined}
          className={`${inputClass} sm:max-w-xs`}
        />
        {hint && (
          <p id="alert-phone-hint" className="mt-1.5 text-xs text-amber-700">
            {hint}
          </p>
        )}
      </Section>
    </>
  );
}

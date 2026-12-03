// Logique pure de l'assistant de configuration : aucune dépendance d'exécution.

export type Sector = "premium" | "realestate" | "ecommerce" | "saas" | "creators" | "education" | "agency" | "other";
export type Starter = "customer" | "me";
export type Mission = "support" | "comment_dm" | "reactivation" | "lead_followup" | "reviews";
export type Booking = "none" | "link" | "ai";
export type Volume = "lt10" | "10to50" | "gt50";
export type StepId =
  | "sector" | "starter" | "mission" | "booking" | "calendar" | "availability" | "contacts"
  | "website" | "today" | "channel" | "meet" | "followups" | "test" | "launch";
/** Toutes les étapes possibles (validation côté serveur). */
export const STEPS: StepId[] = [
  "sector", "starter", "mission", "booking", "calendar", "availability", "contacts",
  "website", "today", "channel", "meet", "followups", "test", "launch",
];
export type Day = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export type OnboardingAnswers = {
  sector?: Sector; starter?: Starter; mission?: Mission; booking?: Booking; bookingLink?: string;
  timezone?: string; days?: Days;
  channelsToday?: string[]; volume?: Volume; agency?: boolean; alertPhone?: string;
  eventTypeId?: number; // type de rendez-vous déjà créé par l'assistant
  meetSeen?: boolean; // l'étape « Découvre ton agent » a déjà appliqué ses valeurs par défaut (transparence activée)
};
export type OnboardingState = {
  agentId: number | null; step: StepId; answers: OnboardingAnswers; done: boolean; dismissed: boolean;
};

export type DayHours = { on: boolean; start: string; end: string };
export type Days = Record<Day, DayHours>;

/** Les jours dans l'ordre de la semaine, avec leur nom en minuscules (milieu de phrase). */
export const DAY_NAMES: [Day, string][] = [
  ["mon", "lundi"], ["tue", "mardi"], ["wed", "mercredi"], ["thu", "jeudi"], ["fri", "vendredi"], ["sat", "samedi"], ["sun", "dimanche"],
];
const OPEN: DayHours = { on: true, start: "09:00", end: "18:00" };
const CLOSED: DayHours = { on: false, start: "09:00", end: "18:00" };
/** Disponibilités par défaut : du lundi au vendredi, 09:00–18:00. */
export const DEFAULT_DAYS: Days = { mon: OPEN, tue: OPEN, wed: OPEN, thu: OPEN, fri: OPEN, sat: CLOSED, sun: CLOSED };

/** Jour ouvert dont l'heure de fin n'est pas après l'heure de début (heures « HH:MM »). */
export function badHours(v: DayHours): boolean {
  return v.on && v.end <= v.start;
}

/** Lien de réservation utilisable : une adresse web complète, en http(s). */
export function isBookingLink(link: string): boolean {
  return /^https?:\/\/\S+\.\S+/i.test(link.trim());
}

export const MISSIONS: Record<Mission, { starter: Starter; soon?: boolean }> = {
  support: { starter: "customer" },
  comment_dm: { starter: "customer", soon: true },
  reactivation: { starter: "me" },
  lead_followup: { starter: "me" },
  reviews: { starter: "me" },
};

export function stepsFor(a: OnboardingAnswers): StepId[] {
  const steps: StepId[] = ["sector", "starter", "mission", "booking"];
  if (a.booking === "ai") steps.push("calendar", "availability");
  steps.push("website", "today");
  if (a.mission === "reactivation" || a.volume === "lt10") steps.push("contacts");
  steps.push("channel", "meet", "followups", "test", "launch");
  return steps;
}

export function setAnswer<K extends keyof OnboardingAnswers>(
  a: OnboardingAnswers, key: K, value: OnboardingAnswers[K],
): OnboardingAnswers {
  const next: OnboardingAnswers = { ...a, [key]: value };
  if (next.mission && next.starter && MISSIONS[next.mission].starter !== next.starter) {
    delete next.mission;
  }
  return next;
}

export function blockedReason(
  step: StepId,
  a: OnboardingAnswers,
  ctx: { agentId: number | null; sourcesPicked: number; channelConnected: boolean },
): string | null {
  switch (step) {
    case "sector":
      return a.sector ? null : "Choisis ton secteur pour continuer.";
    case "starter":
      return a.starter ? null : "Dis-nous qui écrit en premier pour continuer.";
    case "mission":
      if (!a.mission) return "Choisis une mission pour continuer.";
      if (MISSIONS[a.mission].soon) return "Cette mission arrive bientôt. Choisis-en une autre pour continuer.";
      return null;
    case "booking":
      if (!a.booking) return "Choisis comment gérer les rendez-vous pour continuer.";
      if (a.booking === "link" && !a.bookingLink?.trim()) return "Colle ton lien de réservation pour continuer.";
      if (a.booking === "link" && !isBookingLink(a.bookingLink ?? "")) return "Colle un lien qui commence par https://";
      return null;
    case "availability": {
      const days = a.days ?? DEFAULT_DAYS;
      if (DAY_NAMES.every(([d]) => !days[d]?.on)) return "Ouvre au moins un jour pour continuer.";
      const bad = DAY_NAMES.find(([d]) => days[d] && badHours(days[d]));
      return bad ? `Vérifie les horaires de ${bad[1]} : la fin doit être après le début.` : null;
    }
    case "website":
      if (ctx.agentId === null) return "Crée ton agent pour continuer.";
      if (ctx.sourcesPicked < 1) return "Choisis au moins une source pour continuer.";
      return null;
    case "channel":
      return ctx.channelConnected ? null : "Connecte au moins un canal pour continuer.";
    default:
      return null;
  }
}

export function roleFor(m: Mission | undefined): "sales" | "support" {
  return m === "support" ? "support" : "sales";
}

const SECTOR_LABEL: Record<Sector, string> = {
  premium: "des services haut de gamme",
  realestate: "l'immobilier",
  ecommerce: "l'e-commerce",
  saas: "un logiciel en ligne (SaaS)",
  creators: "la création de contenu",
  education: "la formation",
  agency: "une agence",
  other: "une activité de service",
};

const MISSION_LABEL: Record<Mission, string> = {
  support: "répondre aux questions des clients et les aider",
  comment_dm: "transformer les commentaires en conversations privées",
  reactivation: "réactiver les anciens contacts qui ne répondent plus",
  lead_followup: "relancer les nouveaux prospects jusqu'à leur réponse",
  reviews: "demander des avis aux clients satisfaits",
};

export function briefFor(a: OnboardingAnswers): string {
  const parts: string[] = [];
  if (a.sector) parts.push(`Tu travailles dans ${SECTOR_LABEL[a.sector]}.`);
  if (a.starter) {
    parts.push(
      a.starter === "customer"
        ? "Le client écrit en premier : réponds-lui avec clarté."
        : "C'est toi qui écris en premier : engage la conversation avec tact.",
    );
  }
  if (a.mission) parts.push(`Ta mission : ${MISSION_LABEL[a.mission]}.`);
  if (a.booking === "link" && a.bookingLink?.trim()) {
    parts.push(`Pour prendre rendez-vous, partage ce lien de réservation : ${a.bookingLink.trim()}`);
  }
  return parts.join(" ");
}

export type Routing = Record<"whatsapp" | "instagram" | "web", number | null>; // null = Automatique, 0 = Personne

export function channelOwners(
  routing: Routing, defaultAgentId: number | null, newAgentId: number,
): Record<keyof Routing, number | null> {
  const out = {} as Record<keyof Routing, number | null>;
  for (const k of ["whatsapp", "instagram", "web"] as const) {
    const v = routing[k];
    const owner = v === null ? defaultAgentId : v === 0 ? null : v;
    out[k] = owner === newAgentId ? null : owner;
  }
  return out;
}

const DAY_INDEX: Record<Day, string> = { sun: "0", mon: "1", tue: "2", wed: "3", thu: "4", fri: "5", sat: "6" };

export function weeklyFrom(days: NonNullable<OnboardingAnswers["days"]>): Record<string, [string, string][]> {
  const out: Record<string, [string, string][]> = {};
  for (const d of Object.keys(DAY_INDEX) as Day[]) {
    const v = days[d];
    out[DAY_INDEX[d]] = v?.on ? [[v.start, v.end]] : [];
  }
  return out;
}

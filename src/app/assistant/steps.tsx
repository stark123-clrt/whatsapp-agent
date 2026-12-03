import type { JSX } from "react";
import type { OnboardingState, StepId } from "@/lib/onboarding-flow";
import { WebsiteStep } from "./step-website";
import type { StepProps } from "./wizard";
import { AvailabilityStep, BookingStep, CalendarStep, ContactsStep, MissionStep, SectorStep, StarterStep, TodayStep } from "./steps-questions";

/**
 * Registre des étapes de l'assistant : le seul endroit à toucher pour brancher une étape.
 * - `title` / `subtitle` : affichés tant que l'étape n'a pas de `View`, et repris par l'écran « Reprendre ».
 * - `View` : le contenu de l'étape (il affiche lui-même son `StepTitle`).
 * - `onLaunch` : action du bouton « Lancer mon agent IA » (dernière étape seulement).
 */
export type LaunchContext = { state: OnboardingState; go: (href: string) => void };

export type StepView = {
  title: string;
  subtitle?: string;
  View?: (p: StepProps) => JSX.Element;
  onLaunch?: (p: LaunchContext) => Promise<void>;
};

export const STEP_VIEWS: Record<StepId, StepView> = {
  sector: { title: "Dans quel secteur travailles-tu ?", View: SectorStep },
  starter: { title: "Qui écrit en premier ?", View: StarterStep },
  mission: { title: "Quelle est la mission principale de ton agent ?", View: MissionStep },
  booking: { title: "Comment gères-tu les rendez-vous ?", View: BookingStep },
  calendar: { title: "Connecte ton Google Agenda", View: CalendarStep },
  availability: { title: "Quand es-tu disponible ?", View: AvailabilityStep },
  contacts: { title: "Importe tes contacts", View: ContactsStep },
  website: { title: "Ton site web et ta langue", View: WebsiteStep },
  today: { title: "Où tes clients t'écrivent-ils aujourd'hui ?", View: TodayStep },
  channel: { title: "Connecte un canal" },
  meet: { title: "Découvre ton agent" },
  followups: { title: "Relances" },
  test: { title: "Tester et ajuster" },
  launch: { title: "Lancement" },
};

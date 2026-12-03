import "server-only";

import { db } from "./db";
import { listAgents } from "./kb";
import { STEPS, type OnboardingAnswers, type OnboardingState } from "./onboarding-flow";

/**
 * État de l'assistant de configuration, stocké dans app_settings (clé « onboarding »)
 * pour survivre aux redémarrages et suivre l'espace de travail.
 */

db.exec(`CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);

const KEY = "onboarding";

const DEFAULT_STATE: OnboardingState = { agentId: null, step: "sector", answers: {}, done: false, dismissed: false };

// Clés de réponses connues : tout le reste est ignoré.
const ANSWER_KEYS = [
  "sector", "starter", "mission", "booking", "bookingLink", "timezone", "days",
  "channelsToday", "volume", "agency", "alertPhone", "eventTypeId", "meetSeen",
] as const;

function cleanAnswers(raw: unknown): OnboardingAnswers {
  const out: Record<string, unknown> = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const k of ANSWER_KEYS) {
      const v = (raw as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = v;
    }
  }
  return out as OnboardingAnswers;
}

const isStep = (v: unknown): v is OnboardingState["step"] => typeof v === "string" && (STEPS as string[]).includes(v);

export function getOnboarding(): OnboardingState {
  const row = db.prepare(`SELECT value FROM app_settings WHERE key = ?`).get(KEY) as { value: string } | undefined;
  let raw: Partial<OnboardingState> = {};
  try {
    raw = row ? (JSON.parse(row.value) as Partial<OnboardingState>) : {};
  } catch {
    /* valeurs par défaut */
  }
  return {
    agentId: Number.isInteger(raw.agentId) ? (raw.agentId as number) : null,
    step: isStep(raw.step) ? raw.step : DEFAULT_STATE.step,
    answers: cleanAnswers(raw.answers),
    done: raw.done === true,
    dismissed: raw.dismissed === true,
  };
}

export function saveOnboarding(patch: Partial<OnboardingState>): OnboardingState {
  const cur = getOnboarding();
  const next: OnboardingState = {
    agentId: patch.agentId === null ? null : Number.isInteger(patch.agentId) ? (patch.agentId as number) : cur.agentId,
    step: isStep(patch.step) ? patch.step : cur.step,
    answers: patch.answers !== undefined ? cleanAnswers(patch.answers) : cur.answers,
    done: typeof patch.done === "boolean" ? patch.done : cur.done,
    dismissed: typeof patch.dismissed === "boolean" ? patch.dismissed : cur.dismissed,
  };
  db.prepare(`INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(KEY, JSON.stringify(next));
  return next;
}

/** L'assistant s'ouvre tout seul tant qu'il n'est ni terminé, ni refusé, et qu'aucun agent n'existe. */
export function shouldAutoOpen(): boolean {
  const s = getOnboarding();
  return !s.done && !s.dismissed && listAgents().length === 0;
}

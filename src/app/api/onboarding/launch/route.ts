import type { NextRequest } from "next/server";
import { cleanBookingLink } from "@/lib/agent-settings";
import { saveEventType } from "@/lib/appointments";
import { getAgent, inTransaction, saveAgentSettings, updateAgent } from "@/lib/kb";
import { getOnboarding, saveOnboarding } from "@/lib/onboarding";
import { DEFAULT_DAYS, weeklyFrom } from "@/lib/onboarding-flow";
import { ROUTED_CHANNELS, setChannelAgent } from "@/lib/routing";

const validTimezone = (tz: unknown): tz is string => {
  if (typeof tz !== "string" || !tz) return false;
  try {
    new Intl.DateTimeFormat("fr-FR", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/**
 * « Lancer mon agent IA » (dernière étape de l'assistant de configuration).
 * N'attend pas la fin de la lecture des pages : la rédaction des instructions garde ces réglages.
 */
export async function POST(req: NextRequest) {
  const raw: unknown = await req.json().catch(() => null);
  const b = (raw && typeof raw === "object" ? raw : {}) as { agentId?: unknown; channels?: unknown };
  const onboarding = getOnboarding();
  // Un second lancement réappliquerait d'anciennes réponses à un agent déjà en service.
  if (onboarding.done) return Response.json({ error: "Ton agent est déjà lancé." }, { status: 409 });
  const id = Number(b.agentId);
  // Seul l'agent rattaché à l'assistant peut être lancé d'ici.
  if (onboarding.agentId === null || id !== onboarding.agentId) {
    return Response.json({ error: "Cet agent n'est pas celui de l'assistant. Recharge la page." }, { status: 400 });
  }
  const agent = getAgent(id);
  if (!agent) return Response.json({ error: "Agent introuvable." }, { status: 404 });
  // Seuls les canaux routés sont pris en compte ; le reste est ignoré.
  const asked = Array.isArray(b.channels) ? (b.channels as unknown[]) : [];
  const channels = ROUTED_CHANNELS.filter((c) => asked.includes(c));

  try {
    // Tout ou rien : un échec ne laisse pas de canal relié à un agent resté en pause.
    inTransaction(() => {
      // 1. Les canaux libres et ceux confiés au nouvel agent.
      for (const c of channels) setChannelAgent(c, id);

      // 2. Les rendez-vous, d'après les réponses de l'assistant.
      const { answers } = getOnboarding();
      if (answers.booking === "ai" && answers.eventTypeId === undefined) {
        // Un seul type créé par l'assistant : son id est gardé tout de suite, un nouvel essai n'en crée pas d'autre.
        const type = saveEventType(null, { name: `Rendez-vous avec ${agent.name}`, weekly: weeklyFrom(answers.days ?? DEFAULT_DAYS) });
        saveOnboarding({ answers: { ...answers, eventTypeId: type.id } });
      }
      const s = getAgent(id)?.settings ?? agent.settings;
      saveAgentSettings(
        id,
        {
          ...s,
          capabilities: { ...s.capabilities, bookAppointments: answers.booking === "ai" },
          bookingLink: answers.booking === "link" ? cleanBookingLink(answers.bookingLink) : "",
          hours: validTimezone(answers.timezone) ? { ...s.hours, timezone: answers.timezone } : s.hours,
          testMode: false,
        },
        "Lancement depuis l'assistant",
      );

      // 3. L'agent passe en actif, 4. l'assistant est terminé.
      updateAgent(id, { status: "active" });
      saveOnboarding({ done: true });
    });
    return Response.json({ agent: getAgent(id) });
  } catch (e) {
    console.error("[onboarding] lancement", e);
    return Response.json({ error: "Le lancement a échoué. Réessaie dans un instant." }, { status: 500 });
  }
}

import "server-only";

import { isOpenNow } from "./agent-settings";
import { agentOf, replyPending, sendFollowup } from "./agent";
import { chatsForScheduler, getMessages } from "./db";
import { getSocket } from "./whatsapp";
import { aiPausedAll, autoArchive, inQuietHours } from "./general-settings";

/**
 * Tâches de fond, toutes les minutes :
 * - réponses mises en attente hors des heures d'activité ;
 * - relances automatiques (onglet « Suivis » de l'agent).
 */

const TICK_MS = 60_000;
const MAX_FOLLOWUPS_PER_TICK = 3; // prudence : pas de rafale de relances

const g = globalThis as typeof globalThis & { __scheduler?: NodeJS.Timeout; __schedulerBusy?: boolean };

export function startScheduler() {
  if (g.__scheduler) return;
  g.__scheduler = setInterval(() => void tick(), TICK_MS);
}

let lastArchive = 0;

async function tick() {
  if (g.__schedulerBusy) return;
  // Archivage automatique des conversations inactives (une fois par heure).
  if (Date.now() - lastArchive > 3_600_000) {
    lastArchive = Date.now();
    try {
      const n = autoArchive();
      if (n) console.log(`[archivage] ${n} conversation(s) inactive(s) archivée(s)`);
    } catch {
      /* rien */
    }
  }
  if (aiPausedAll()) return; // interrupteur général : ni réponse différée ni relance
  const sock = getSocket();
  if (!sock) return;
  g.__schedulerBusy = true;
  try {
    let followups = 0;
    const quiet = inQuietHours();
    for (const chat of chatsForScheduler()) {
      // Réponses différées et relances partent par WhatsApp : jamais sur Instagram ni le site
      // (un identifiant Instagram n'est pas un numéro WhatsApp).
      if (chat.channel !== "whatsapp") continue;
      const agent = agentOf(chat.jid);
      if (!agent || agent.status !== "active" || !isOpenNow(agent.settings)) continue;

      if (chat.pendingReply) {
        replyPending(sock, chat.jid);
        continue;
      }

      // Relances : seulement si le dernier message vient de nous et que le contact n'a pas répondu.
      const fu = agent.settings.followups;
      if (!fu.enabled || !chat.followups || chat.aiPaused || followups >= MAX_FOLLOWUPS_PER_TICK) continue;
      if (quiet) continue; // heures calmes : pas de relance la nuit
      // Relance UNIQUEMENT si le dernier message vient de l'IA elle-même : jamais quand c'est toi qui as écrit
      // en dernier (conversation personnelle, reprise en main) ni sur un historique réimporté.
      const recent = getMessages(chat.jid, 50);
      const last = recent.at(-1);
      if (!last || last.sender !== "ai") continue;
      // Il faut un vrai échange récent avec le contact (30 jours au plus), pas une vieille conversation.
      const lastIn = recent.filter((m) => m.sender === "contact").at(-1);
      if (!lastIn || Date.now() - lastIn.ts > 30 * 86_400_000) continue;

      const plan = fu.cycles.flatMap((c) => Array.from({ length: Math.max(1, Math.min(3, c.messages)) }, () => c));
      const step = plan[chat.followupStage];
      if (!step) continue; // toutes les relances ont été envoyées
      if (Date.now() - last.ts < step.delayHours * 3_600_000) continue;

      followups++;
      await sendFollowup(sock, chat.jid, agent, step.tone, chat.followupStage).catch(() => {});
    }
  } finally {
    g.__schedulerBusy = false;
  }
}

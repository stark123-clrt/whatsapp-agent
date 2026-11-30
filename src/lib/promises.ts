import "server-only";

import { generateReply } from "./ai";
import { db, getChat } from "./db";
import { createTask, typeByName } from "./tasks";

/**
 * Promesses non tenues : après chaque réponse envoyée par l'agent, on vérifie s'il a promis quelque chose
 * qu'il ne peut pas faire seul (rappeler, confirmer un rendez-vous qu'il ne peut pas réserver, faire
 * intervenir l'équipe, envoyer un document plus tard, vérifier un stock…). Si oui, une tâche
 * « Alerte humaine » est créée pour qu'une personne de l'équipe s'en occupe, avec la phrase exacte.
 * Un premier filtre (mots-clés) évite d'appeler l'IA pour les réponses ordinaires.
 */

const HINTS =
  /(rappel|recontact|reviens? vers|revenir vers|l['’]équipe|un conseiller|un collègue|un responsable|je (vous|te) confirme|c['’]est (noté|réservé|confirmé)|rendez-vous|rdv|on (vous|t['’])attend|je (vous|t['’])envoie .*(plus tard|dès que|bientôt)|je (vais|vous|te) (vérifier|regarder|transmettre)|je transmets|je fais suivre|nous allons|on va (vous|te)|dans la journée|demain|sous \d+ ?(h|heures|jours)|rembours|échange|livraison (prévue|garantie))/i;

type Verdict = { promise: boolean; title?: string; detail?: string };

export async function checkPromise(jid: string, sentText: string) {
  try {
    if (!sentText || !HINTS.test(sentText)) return;
    const chat = getChat(jid);
    if (!chat) return;
    // L'agent vient de réserver un rendez-vous lui-même : ce n'est pas une promesse à tenir.
    const booked = db.prepare(`SELECT 1 FROM appointments WHERE jid = ? AND created_at > ?`).get(jid, Date.now() - 15 * 60_000);
    if (booked) return;
    const raw = await generateReply(
      [
        {
          role: "system",
          content:
            "Tu contrôles les messages d'un assistant IA de service client. Il peut répondre aux questions, donner des informations, des prix et des liens. " +
            "Il NE PEUT PAS : rappeler quelqu'un, réserver ou confirmer un rendez-vous, faire intervenir l'équipe, envoyer quelque chose plus tard, vérifier un stock ou une commande, rembourser, échanger, promettre une date de livraison. " +
            "Détermine si le message ci-dessous contient un engagement de ce type qu'un humain devra tenir. Réponds UNIQUEMENT en JSON : " +
            '{"promise": true|false, "title": "action à faire par l\'équipe, 8 mots max, en français", "detail": "ce qui a été promis et à qui, une phrase"}',
        },
        { role: "user", content: sentText.slice(0, 1500) },
      ],
      { temperature: 0, maxTokens: 400 },
    );
    const v = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as Verdict;
    if (!v.promise) return;
    // Pas de doublon : une alerte ouverte de l'IA pour ce contact dans les 6 dernières heures suffit.
    const recent = db.prepare(`SELECT 1 FROM tasks WHERE jid = ? AND source = 'ia' AND done = 0 AND created_at > ?`).get(jid, Date.now() - 6 * 3_600_000);
    if (recent) return;
    const who = chat.customName ?? chat.name ?? (chat.phone ? `+${chat.phone}` : "ce contact");
    createTask(
      {
        title: (v.title || "Tenir la promesse faite au contact").slice(0, 120),
        description: `${v.detail ?? "L'agent a pris un engagement qu'il ne peut pas tenir seul."}\n\nMessage envoyé à ${who} : « ${sentText.slice(0, 600)} »`,
        typeId: typeByName("Alerte humaine")?.id ?? null,
        priority: "high",
        jid,
      },
      { source: "ia" },
    );
    console.log(`[tâches] promesse à tenir détectée (${who})`);
  } catch {
    /* contrôle facultatif : une erreur ici ne doit jamais gêner la conversation */
  }
}

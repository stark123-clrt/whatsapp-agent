import type { NextRequest } from "next/server";
import { completeJob, lateResultMessage } from "@/lib/custom-functions";
import { deliverLateFunctionResult } from "@/lib/agent";

/**
 * Fonctions personnalisées, « Résultat plus tard » : le service (n8n, Make, Zapier…) envoie ici le résultat
 * d'une tâche longue. Lien public mais secret et à usage unique (jeton aléatoire), valable 24 h.
 * Le corps (JSON de préférence, sinon texte) est le résultat ; l'agent l'annonce ensuite au client.
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/public/fonctions/callback/[token]">) {
  const { token } = await ctx.params;
  const text = await req.text().catch(() => "");
  if (text.length > 200_000) return Response.json({ ok: false, error: "Résultat trop volumineux (200 Ko maximum)." }, { status: 413 });
  let payload: unknown = text;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    /* résultat en texte simple */
  }

  let done;
  try {
    done = completeJob(token, payload);
  } catch (err) {
    const status = (err as { status?: number }).status ?? 400;
    return Response.json({ ok: false, error: err instanceof Error ? err.message : "Erreur" }, { status });
  }

  const { job, fn, forAi } = done;
  // Test depuis la page Fonctions : pas de discussion, le résultat est seulement affiché.
  if (job.test || !job.jid) return Response.json({ ok: true, delivered: "test" });

  // L'agent rédige et envoie le message en arrière-plan : le service reçoit sa réponse tout de suite.
  const jid = job.jid;
  void deliverLateFunctionResult(jid, job.agentId, lateResultMessage(fn, job.functionName, forAi)).catch(() => {
    /* déjà inscrit dans le journal de l'agent */
  });
  return Response.json({ ok: true, delivered: "queued" });
}

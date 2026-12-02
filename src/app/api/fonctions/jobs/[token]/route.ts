import type { NextRequest } from "next/server";
import { getJob } from "@/lib/custom-functions";

// Test d'une fonction « Résultat plus tard » : la page interroge ici jusqu'à l'arrivée du résultat.
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/fonctions/jobs/[token]">) {
  const { token } = await ctx.params;
  const job = getJob(token);
  if (!job) return Response.json({ error: "Tâche introuvable." }, { status: 404 });
  return Response.json({ status: job.status, result: job.result, error: job.error, doneAt: job.doneAt });
}

import type { NextRequest } from "next/server";
import { saveSummaryConfig, type SummaryConfig } from "@/lib/summaries";

// Réglages des résumés : sections (ordre, titre, consigne, activée), tâches, heure, e-mail.
export async function PUT(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as Partial<SummaryConfig>;
  const patch: Partial<SummaryConfig> = {};
  if (typeof b.enabled === "boolean") patch.enabled = b.enabled;
  if (typeof b.createTasks === "boolean") patch.createTasks = b.createTasks;
  if (typeof b.email === "boolean") patch.email = b.email;
  if (Number.isInteger(b.hour) && b.hour! >= 0 && b.hour! <= 23) patch.hour = b.hour;
  if (Array.isArray(b.sections)) patch.sections = b.sections;
  return Response.json({ config: saveSummaryConfig(patch) });
}

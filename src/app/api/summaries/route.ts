import type { NextRequest } from "next/server";
import { generateSummary, getSummary, getSummaryConfig, parisDay, summaryDays, validDay } from "@/lib/summaries";

// Résumé d'un jour : ?day=AAAA-MM-JJ (aujourd'hui par défaut).
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("day");
  const day = validDay(q) ? q : parisDay();
  return Response.json({ summary: getSummary(day), today: parisDay(), days: summaryDays(), config: getSummaryConfig() });
}

// Rédige (ou réécrit) le résumé : { day }
export async function POST(req: NextRequest) {
  const { day } = (await req.json().catch(() => ({}))) as { day?: string };
  if (!validDay(day ?? null) || day! > parisDay()) return Response.json({ error: "Date invalide" }, { status: 400 });
  try {
    return Response.json({ summary: await generateSummary(day!) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Rédaction impossible" }, { status: 400 });
  }
}

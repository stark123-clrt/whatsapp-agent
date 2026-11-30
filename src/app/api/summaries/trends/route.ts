import type { NextRequest } from "next/server";
import { analyzeTrends } from "@/lib/summaries";

// Tendances sur 7, 30 ou 90 jours : { days }
export async function POST(req: NextRequest) {
  const { days } = (await req.json().catch(() => ({}))) as { days?: number };
  const n = days === 7 || days === 90 ? days : 30;
  try {
    return Response.json(await analyzeTrends(n));
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Analyse impossible" }, { status: 400 });
  }
}

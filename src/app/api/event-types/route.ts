import type { NextRequest } from "next/server";
import { listEventTypes, saveEventType, type EventTypeInput } from "@/lib/appointments";

export async function GET() {
  return Response.json({ types: listEventTypes() });
}

export async function POST(req: NextRequest) {
  try {
    return Response.json({ type: saveEventType(null, (await req.json().catch(() => ({}))) as EventTypeInput) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Création impossible" }, { status: 400 });
  }
}

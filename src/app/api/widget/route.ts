import { connection, type NextRequest } from "next/server";
import { sentPerDay } from "@/lib/db";
import { getAgent } from "@/lib/kb";
import { createWidget, deleteWidget, getWidget, listWidgets, saveWidget, widgetJidPrefix } from "@/lib/widget";
import { widgetWithDefaults, type WidgetSettings } from "@/lib/widget-settings";

type Body = { id?: number; settings?: Partial<WidgetSettings> };

const unknownAgent = (s?: Partial<WidgetSettings>) => Boolean(s?.agentId) && !getAgent(Number(s!.agentId));

// Widgets de site web, chacun avec son volume d'envoi des 30 derniers jours.
export async function GET() {
  await connection();
  return Response.json({ widgets: listWidgets().map((w) => ({ ...w, volume: sentPerDay("web", 30, widgetJidPrefix(w.key)) })) });
}

// « Ajouter un widget ».
export async function POST(req: NextRequest) {
  const { settings } = (await req.json().catch(() => ({}))) as Body;
  if (unknownAgent(settings)) return Response.json({ error: "Agent introuvable." }, { status: 404 });
  return Response.json({ widget: createWidget(widgetWithDefaults(settings)) });
}

// Enregistre les réglages envoyés (tous, ou seulement l'agent) ; les autres ne changent pas.
export async function PATCH(req: NextRequest) {
  const { id, settings } = (await req.json().catch(() => ({}))) as Body;
  const widget = getWidget(Number(id) || 0);
  if (!widget) return Response.json({ error: "Widget introuvable." }, { status: 404 });
  // Un agent supprimé depuis ne bloque pas l'enregistrement des autres réglages.
  if (settings?.agentId !== widget.settings.agentId && unknownAgent(settings)) return Response.json({ error: "Agent introuvable." }, { status: 404 });
  saveWidget(widget.id, widgetWithDefaults({ ...widget.settings, ...settings }));
  return Response.json({ widget: getWidget(widget.id) });
}

// Zone dangereuse : supprime un widget (?id=…). Les discussions du site restent.
export async function DELETE(req: NextRequest) {
  const widget = getWidget(Number(req.nextUrl.searchParams.get("id")) || 0);
  if (!widget) return Response.json({ error: "Widget introuvable." }, { status: 404 });
  deleteWidget(widget.id);
  return Response.json({ ok: true });
}

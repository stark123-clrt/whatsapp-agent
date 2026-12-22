import { connection, type NextRequest } from "next/server";
import type { Channel } from "@/lib/db";
import { getAgent, type Agent } from "@/lib/kb";
import { NOBODY, ROUTED_CHANNELS, channelAgent, getRouting, setChannelAgent } from "@/lib/routing";
import { listWidgets } from "@/lib/widget";

const brief = (a: Agent | null) => (a ? { id: a.id, name: a.name, status: a.status } : null);

// Agents IA → « Qui répond aux nouvelles conversations » : un agent par canal,
// et pour chaque widget son propre agent (sinon celui du canal « Site web »).
export async function GET() {
  await connection();
  const effective = Object.fromEntries(ROUTED_CHANNELS.map((c) => [c, brief(channelAgent(c))]));
  const widgets = listWidgets().map((w) => {
    const own = w.settings.agentId ? getAgent(w.settings.agentId) : null;
    return { id: w.id, name: w.settings.name, color: w.settings.colors.brand, agentId: own?.id ?? null, effective: brief(own ?? channelAgent("web")) };
  });
  return Response.json({ routing: getRouting(), effective, widgets });
}

export async function PUT(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { channel?: Channel; agentId?: number | null };
  if (!body.channel || !ROUTED_CHANNELS.includes(body.channel)) return Response.json({ error: "Canal inconnu" }, { status: 400 });
  const id = body.agentId === null || body.agentId === undefined ? null : Number(body.agentId);
  if (id !== null && id !== NOBODY && !getAgent(id)) return Response.json({ error: "Agent introuvable" }, { status: 404 });
  setChannelAgent(body.channel, id);
  return Response.json({ ok: true });
}

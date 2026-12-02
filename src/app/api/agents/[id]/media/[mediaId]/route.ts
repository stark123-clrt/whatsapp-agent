import { readFile } from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";
import { MEDIA_DIR } from "@/lib/db";
import { cleanMediaInput, getMedia, unlinkMediaFromAgent, updateMedia } from "@/lib/media";

type Ctx = RouteContext<"/api/agents/[id]/media/[mediaId]">;
const mediaOf = async (ctx: Ctx) => {
  const { id, mediaId } = await ctx.params;
  const m = getMedia(Number(mediaId));
  return m && m.agentIds.includes(Number(id)) ? { m, agentId: Number(id) } : null;
};

// Aperçu du fichier.
export async function GET(_req: NextRequest, ctx: Ctx) {
  const found = await mediaOf(ctx);
  const data = found ? await readFile(path.join(MEDIA_DIR, path.basename(found.m.file))).catch(() => null) : null;
  if (!found || !data) return new Response("Introuvable", { status: 404 });
  return new Response(new Uint8Array(data), { headers: { "Content-Type": found.m.mime } });
}

// Modifie la consigne « quand l'envoyer ».
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const found = await mediaOf(ctx);
  if (!found) return Response.json({ error: "Média introuvable" }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { when?: string };
  updateMedia(found.m.id, cleanMediaInput({ ...found.m, whenToSend: body.when ?? found.m.whenToSend }));
  return Response.json({ ok: true });
}

// Retire le média de cet agent : le fichier reste dans la médiathèque de l'espace.
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const found = await mediaOf(ctx);
  if (!found) return Response.json({ error: "Média introuvable" }, { status: 404 });
  unlinkMediaFromAgent(found.m.id, found.agentId);
  return Response.json({ ok: true });
}

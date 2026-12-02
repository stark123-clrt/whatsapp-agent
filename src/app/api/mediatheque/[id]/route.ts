import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";
import { MEDIA_DIR } from "@/lib/db";
import { cleanMediaInput, deleteMedia, getMedia, updateMedia } from "@/lib/media";

type Ctx = RouteContext<"/api/mediatheque/[id]">;

// Le fichier lui-même (aperçu, lecture).
export async function GET(_req: NextRequest, ctx: Ctx) {
  const m = getMedia(Number((await ctx.params).id));
  const data = m ? await readFile(path.join(MEDIA_DIR, path.basename(m.file))).catch(() => null) : null;
  if (!m || !data) return new Response("Introuvable", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": m.mime,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(m.originalName)}`,
      "Cache-Control": "private, max-age=3600",
    },
  });
}

// Modifier : titre, consigne, groupe, message, limite d'envois, agents.
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const m = getMedia(Number((await ctx.params).id));
  if (!m) return Response.json({ error: "Média introuvable" }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const input = cleanMediaInput({ ...m, ...body });
  if (!input.agentIds.length) return Response.json({ error: "Choisis au moins un agent qui pourra envoyer ce média." }, { status: 400 });
  if (!input.whenToSend) return Response.json({ error: "Indique quand le bot doit envoyer ce fichier." }, { status: 400 });
  return Response.json({ media: updateMedia(m.id, input) });
}

// Supprime le média de l'espace (pour tous les agents) et efface le fichier.
// Les messages déjà envoyés gardent leur propre copie.
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const id = Number((await ctx.params).id);
  if (!getMedia(id)) return Response.json({ error: "Média introuvable" }, { status: 404 });
  const file = deleteMedia(id);
  if (file) await rm(path.join(MEDIA_DIR, path.basename(file)), { force: true });
  return Response.json({ ok: true });
}

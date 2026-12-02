import { connection, type NextRequest } from "next/server";
import { getAgent } from "@/lib/kb";
import { cleanMediaInput, mediaForAgent } from "@/lib/media";
import { saveUpload, UploadError } from "@/app/api/mediatheque/upload";

// Médias attribués à l'agent (ils vivent dans la médiathèque de l'espace).
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/agents/[id]/media">) {
  await connection();
  return Response.json({ media: mediaForAgent(Number((await ctx.params).id)) });
}

// « Ajouter un média » depuis l'agent : le fichier entre dans la médiathèque, attribué à cet agent.
export async function POST(req: NextRequest, ctx: RouteContext<"/api/agents/[id]/media">) {
  const id = Number((await ctx.params).id);
  if (!getAgent(id)) return Response.json({ error: "Agent introuvable" }, { status: 404 });
  const form = await req.formData().catch(() => null);
  const input = cleanMediaInput({
    title: form?.get("title"),
    whenToSend: form?.get("when") ?? form?.get("whenToSend"),
    group: form?.get("group"),
    caption: form?.get("caption"),
    maxSends: form?.get("maxSends"),
    agentIds: [id],
  });
  try {
    await saveUpload(form?.get("file"), input);
  } catch (err) {
    if (err instanceof UploadError) return Response.json({ error: err.message }, { status: err.status });
    throw err;
  }
  return Response.json({ media: mediaForAgent(id) });
}

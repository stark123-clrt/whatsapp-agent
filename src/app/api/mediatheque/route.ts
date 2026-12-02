import { connection, type NextRequest } from "next/server";
import { listAgents } from "@/lib/kb";
import { cleanMediaInput, listMedia, mediaGroups } from "@/lib/media";
import { saveUpload, UploadError } from "./upload";

// Médiathèque de l'espace : tous les fichiers, les agents à qui les attribuer et les groupes existants.
export async function GET() {
  await connection();
  return Response.json({
    media: listMedia(),
    groups: mediaGroups(),
    agents: listAgents().map((a) => ({ id: a.id, name: a.name, status: a.status, updatedAt: a.updatedAt })),
  });
}

// « Ajouter un média » : fichier + titre + quand l'envoyer + agents + groupe + message + limite d'envois.
export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const input = cleanMediaInput({
    title: form?.get("title"),
    whenToSend: form?.get("whenToSend"),
    group: form?.get("group"),
    caption: form?.get("caption"),
    maxSends: form?.get("maxSends"),
    agentIds: form?.get("agentIds"),
  });
  if (!input.agentIds.length) return Response.json({ error: "Choisis au moins un agent qui pourra envoyer ce média." }, { status: 400 });
  if (!input.whenToSend) return Response.json({ error: "Indique quand le bot doit envoyer ce fichier." }, { status: 400 });
  try {
    return Response.json({ media: await saveUpload(form?.get("file"), input) });
  } catch (err) {
    if (err instanceof UploadError) return Response.json({ error: err.message }, { status: err.status });
    throw err;
  }
}

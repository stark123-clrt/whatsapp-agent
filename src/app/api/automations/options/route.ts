import { appUrl } from "@/lib/auth";
import { getLists } from "@/lib/contact-lists";
import { listContacts } from "@/lib/contacts";
import { allTags } from "@/lib/db";
import { listPipelines, listStages } from "@/lib/deals";
import { listEventTypes } from "@/lib/appointments";
import { listAgents } from "@/lib/kb";
import { listTypes } from "@/lib/tasks";

/** Listes de choix de l'éditeur d'automatisations (agents, tags, étapes, types, listes, contacts). */
export async function GET(req: Request) {
  const pipelines = listPipelines();
  return Response.json({
    agents: listAgents().map((a) => ({ id: a.id, name: a.name })),
    tags: allTags(),
    stages: listStages().map((s) => ({ id: s.id, name: s.name, pipeline: pipelines.find((p) => p.id === s.pipelineId)?.name ?? "" })),
    taskTypes: listTypes().map((t) => ({ id: t.id, name: t.name })),
    eventTypes: listEventTypes().map((t) => ({ id: t.id, name: t.name })),
    lists: getLists()
      .filter((l) => l.kind === "static")
      .map((l) => ({ id: l.id, name: l.name })),
    contacts: listContacts()
      .slice(0, 300)
      .map((c) => ({ jid: c.jid, name: c.name ?? (c.phone ? `+${c.phone}` : "Visiteur du site"), channel: c.channel })),
    baseUrl: appUrl(req),
  });
}

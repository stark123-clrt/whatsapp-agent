import { connection, type NextRequest } from "next/server";
import { addPage, copyPagesToAgent, createAgent, createSource, getAgent, inTransaction, listAgents, type AgentRole } from "@/lib/kb";
import { instructionsText } from "@/lib/agent-settings";
import { prepareAgent } from "@/lib/knowledge";
import { saveOnboarding } from "@/lib/onboarding";
import { normalizeSite } from "@/lib/scraper";

// Liste des agents avec leurs statistiques.
export async function GET() {
  await connection();
  return Response.json({ agents: listAgents() });
}

type Body = {
  role?: AgentRole;
  mode?: "site" | "scratch";
  name?: string;
  language?: string;
  website?: string;
  pages?: string[];
  documents?: { name: string; text: string }[];
  instructions?: string;
  paused?: boolean;
  brief?: string;
  copyPages?: number[];
  agentId?: number;
  /** Envoyé par l'assistant de configuration : un nouvel agent y est rattaché tout de suite, côté serveur. */
  onboarding?: boolean;
};

// Crée un agent (ou, avec `agentId`, ajoute des sources à un agent existant).
// Avec un site : les pages sont lues et les FAQ générées en arrière-plan.
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as Body;
  const existing = b.agentId != null ? getAgent(Number(b.agentId)) : null;
  if (b.agentId != null && !existing) return Response.json({ error: "Agent introuvable." }, { status: 404 });
  const name = existing ? existing.name : b.name?.trim();
  if (!name) return Response.json({ error: "Donne un nom à l'agent." }, { status: 400 });
  const role: AgentRole = b.role === "support" ? "support" : "sales";
  const pages = (b.pages ?? []).filter((p) => typeof p === "string").slice(0, 25);
  const documents = (b.documents ?? []).filter((d) => d?.text?.trim()).slice(0, 10);
  const copyPages = (Array.isArray(b.copyPages) ? b.copyPages : []).filter((n) => Number.isInteger(n)).slice(0, 200);
  const brief = typeof b.brief === "string" ? b.brief.trim().slice(0, 1500) : "";

  let website: string | null = null;
  if (b.mode === "site") {
    // Sans adresse mais avec des pages copiées : on crée l'agent sans site.
    if ((b.website ?? "").trim() || copyPages.length === 0) {
      try {
        website = normalizeSite(b.website ?? "").hostname.replace(/^www\./, "");
      } catch {
        return Response.json({ error: "Adresse du site invalide. Vérifie-la et réessaie." }, { status: 400 });
      }
    }
    // Des pages copiées suffisent comme source : la règle « au moins une page » ne s'applique pas alors.
    if (pages.length === 0 && copyPages.length === 0) {
      return Response.json({ error: "Clique sur « Trouver des pages » et choisis au moins une page." }, { status: 400 });
    }
  }

  class NothingToCopy extends Error {}
  let id = 0;
  const newPageIds: number[] = [];
  let copied: number[] = [];
  try {
    inTransaction(() => {
      id = existing
        ? existing.id
        : createAgent({
            name,
            role,
            language: b.language || "fr",
            instructions: b.instructions?.trim() ?? "",
            website,
            status: b.paused ? "paused" : "active",
          });
      if (website && pages.length) {
        const source = createSource(id, "site", website);
        for (const url of pages) {
          try {
            normalizeSite(url);
            newPageIds.push(addPage(source, url, null));
          } catch {
            // adresse refusée : ignorée
          }
        }
      }
      if (documents.length) {
        const source = createSource(id, "document", "Documents");
        for (const d of documents) newPageIds.push(addPage(source, d.name.slice(0, 120), d.name.slice(0, 120), d.text.slice(0, 40_000)));
      }
      copied = copyPages.length ? copyPagesToAgent(id, copyPages) : [];
      // Rien à apprendre pour un nouvel agent : on annule tout plutôt que de créer un agent vide.
      if (!existing && copyPages.length && !newPageIds.length && !copied.length) throw new NothingToCopy();
    });
  } catch (err) {
    if (err instanceof NothingToCopy) {
      return Response.json({ error: "Aucune page prête à réutiliser. Choisis d'autres pages ou ajoute ton site." }, { status: 400 });
    }
    throw err;
  }
  // Rattaché dans la même requête : un rechargement de l'assistant ne recrée pas un second agent.
  if (!existing && b.onboarding === true) saveOnboarding({ agentId: id });

  if (newPageIds.length || copied.length) {
    // Instructions rédigées par l'IA si aucune n'a été écrite. Pour un agent existant : seulement s'il n'en a pas encore
    // (on n'écrase jamais un texte déjà en place).
    const hasInstructions = existing ? !!(instructionsText(existing.settings) || existing.instructions).trim() : !!b.instructions?.trim();
    prepareAgent(id, newPageIds, !hasInstructions, brief || undefined);
  }
  return Response.json({ agent: getAgent(id), copied: copied.length });
}

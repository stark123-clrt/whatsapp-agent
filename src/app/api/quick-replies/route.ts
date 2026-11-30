import type { NextRequest } from "next/server";
import { getGeneral, listQuickReplies, saveQuickReplies } from "@/lib/general-settings";

export async function GET() {
  return Response.json({ items: listQuickReplies(), shown: getGeneral().quickRepliesShown });
}

// Remplace la liste : { items: [{ label, text }] }
export async function PUT(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { items?: { label?: string; text?: string }[] };
  if (!Array.isArray(b.items)) return Response.json({ error: "Requête invalide" }, { status: 400 });
  return Response.json({ items: saveQuickReplies(b.items) });
}

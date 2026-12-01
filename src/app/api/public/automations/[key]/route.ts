import type { NextRequest } from "next/server";
import { fireWebhook } from "@/lib/automations";

/**
 * Webhook d'une automatisation : un autre outil (formulaire, Zapier, Make…) envoie des données en JSON
 * à l'adresse secrète. Si elles contiennent « phone » ou « email », le contact correspondant est retrouvé.
 */
const g = globalThis as typeof globalThis & { __hookHits?: Map<string, number[]> };

export async function POST(req: NextRequest, ctx: RouteContext<"/api/public/automations/[key]">) {
  const key = (await ctx.params).key;
  // Anti-abus : 60 appels par minute et par adresse.
  g.__hookHits ??= new Map();
  const hits = (g.__hookHits.get(key) ?? []).filter((x) => x > Date.now() - 60_000);
  if (hits.length >= 60) return Response.json({ error: "Trop d'appels, réessaie dans une minute." }, { status: 429 });
  g.__hookHits.set(key, [...hits, Date.now()]);

  const text = await req.text().catch(() => "");
  if (text.length > 100_000) return Response.json({ error: "Données trop volumineuses" }, { status: 413 });
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : Object.fromEntries(req.nextUrl.searchParams);
  } catch {
    body = Object.fromEntries(new URLSearchParams(text));
  }
  const runId = fireWebhook(key, body);
  if (runId === null) return Response.json({ error: "Webhook inconnu ou automatisation désactivée" }, { status: 404 });
  return Response.json({ ok: true, runId });
}

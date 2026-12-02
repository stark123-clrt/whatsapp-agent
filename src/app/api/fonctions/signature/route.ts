import type { NextRequest } from "next/server";
import { setSigning } from "@/lib/custom-functions";

// « Signature des requêtes » : active/désactive, ou génère un nouveau secret.
export async function POST(req: NextRequest) {
  const { enabled, regenerate } = ((await req.json().catch(() => ({}))) ?? {}) as { enabled?: boolean; regenerate?: boolean };
  const s = setSigning(Boolean(enabled), Boolean(regenerate));
  return Response.json({ enabled: s.enabled, secret: s.secret });
}

import type { NextRequest } from "next/server";
import { originOf } from "@/lib/auth";
import { gcalConnect } from "@/lib/google-calendar";
import { adminCheck } from "../admin";

// Retour de Google : vérifie l'état anti-falsification puis enregistre la connexion de l'agenda.
export async function GET(req: NextRequest) {
  const origin = originOf(req);
  const back = (msg: string) =>
    new Response(null, { status: 302, headers: { Location: `${origin}/rendez-vous?gcal=${encodeURIComponent(msg)}`, "Set-Cookie": "gcal_state=; Path=/api/google-calendar; Max-Age=0" } });
  const q = req.nextUrl.searchParams;
  if (q.get("error")) return back(q.get("error") === "access_denied" ? "Connexion annulée : tu n'as pas autorisé l'accès à l'agenda." : `Google a refusé : ${q.get("error")}`);
  const state = req.cookies.get("gcal_state")?.value;
  const code = q.get("code");
  if (!code || !state || state !== q.get("state")) return back("La connexion a expiré, réessaie.");
  if (!(await adminCheck())) return back("Seul un administrateur peut connecter Google Agenda.");
  try {
    await gcalConnect(code, `${origin}/api/google-calendar/callback`);
    return back("ok");
  } catch (err) {
    return back(err instanceof Error ? err.message : "Connexion impossible.");
  }
}

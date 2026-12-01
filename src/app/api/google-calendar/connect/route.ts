import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { originOf } from "@/lib/auth";
import { gcalAuthUrl, gcalAvailable } from "@/lib/google-calendar";
import { isSecure } from "@/lib/session";
import { adminCheck } from "../admin";

// Bouton « Connecter Google Agenda » : départ vers l'écran d'autorisation de Google.
export async function GET(req: NextRequest) {
  const origin = originOf(req);
  if (!gcalAvailable()) return Response.redirect(`${origin}/rendez-vous?gcal=${encodeURIComponent("La connexion Google n'est pas configurée sur le serveur.")}`);
  if (!(await adminCheck())) return Response.redirect(`${origin}/rendez-vous?gcal=${encodeURIComponent("Seul un administrateur peut connecter Google Agenda.")}`);
  const state = randomBytes(16).toString("base64url");
  const cookie = [`gcal_state=${state}`, "Path=/api/google-calendar", "HttpOnly", "SameSite=Lax", "Max-Age=600", isSecure(req) ? "Secure" : ""].filter(Boolean).join("; ");
  return new Response(null, { status: 302, headers: { Location: gcalAuthUrl(`${origin}/api/google-calendar/callback`, state), "Set-Cookie": cookie } });
}

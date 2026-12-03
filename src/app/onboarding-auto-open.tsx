"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { isPublicPath } from "./public-paths";

const SEEN = "onboarding-auto-open";
let checking = false;

/**
 * Ouvre l'assistant de configuration tout seul à la première visite d'un espace sans agent,
 * une seule fois par session du navigateur (sessionStorage). Ne rend rien.
 */
export function OnboardingAutoOpen() {
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (isPublicPath(pathname)) return;
    // Déjà dans l'assistant : on ne le rouvrira pas une fois quitté (« Plus tard »).
    if (pathname === "/assistant") {
      sessionStorage.setItem(SEEN, "1");
      return;
    }
    if (checking || sessionStorage.getItem(SEEN)) return;
    checking = true;
    fetch("/api/onboarding", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ autoOpen?: boolean }>) : null))
      .then((d) => {
        if (!d) return;
        sessionStorage.setItem(SEEN, "1");
        if (d.autoOpen) router.replace("/assistant");
      })
      .catch(() => {})
      .finally(() => {
        checking = false;
      });
  }, [pathname, router]);
  return null;
}

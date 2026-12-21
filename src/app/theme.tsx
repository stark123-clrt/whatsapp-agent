"use client";

import { useEffect, useState } from "react";

export type Theme = "light" | "dark";

/**
 * Script lancé avant l'affichage (dans <head>) : applique le thème choisi (ou celui du système)
 * pour éviter un flash blanc en mode sombre.
 */
// Pages publiques (widget des visiteurs, réservation, connexion…) : toujours en clair.
// La page d'accueil des visiteurs retire elle-même le thème (voir _landing/landing.tsx).
export const THEME_INIT_SCRIPT = `try{var p=location.pathname;if(p.indexOf("/w/")===0||p.indexOf("/r/")===0||p.indexOf("/invitation/")===0||p==="/login"||p==="/confidentialite")throw 0;var t=localStorage.getItem("theme");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

/** Thème clair / sombre, gardé dans le navigateur. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => {
    const read = () => setTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");
    const t = setTimeout(read, 0);
    window.addEventListener("theme-changed", read);
    return () => {
      clearTimeout(t);
      window.removeEventListener("theme-changed", read);
    };
  }, []);
  const set = (next: Theme) => {
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("theme", next);
    window.dispatchEvent(new Event("theme-changed"));
  };
  return { theme, set, toggle: () => set(theme === "dark" ? "light" : "dark") };
}

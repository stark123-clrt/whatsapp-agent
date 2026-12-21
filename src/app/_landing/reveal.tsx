"use client";

import { useEffect } from "react";

/**
 * Animations d'apparition de la page d'accueil (comme WOW.js dans le template Cloudly, sans jQuery) :
 * chaque élément [data-reveal] reçoit la classe « is-shown » quand il entre à l'écran, une seule fois.
 * Les styles sont dans globals.css ; avec « réduire les animations » activé, tout s'affiche directement.
 */
export function RevealOnScroll() {
  useEffect(() => {
    const items = document.querySelectorAll<HTMLElement>("[data-reveal]:not(.is-shown)");
    if (!("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-shown"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add("is-shown");
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.12 },
    );
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return null;
}

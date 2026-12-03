"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { MenuIcon, type MenuIconName } from "./icons";
import { useLiveCounts } from "./live-counts";
import { isPublicPath } from "./public-paths";

export type MenuItem = { label: string; href?: string; icon: MenuIconName };

// Les entrées sans `href` sont les pages pas encore construites.
export const SECTIONS: { title?: string; items: MenuItem[] }[] = [
  {
    items: [
      { label: "Tableau de bord", href: "/tableau-de-bord", icon: "dashboard" },
      { label: "Résumés", href: "/resumes", icon: "summaries" },
    ],
  },
  {
    title: "Interagir",
    items: [
      { label: "Discussions", href: "/", icon: "chat" },
      { label: "Campagnes", href: "/campagnes", icon: "campaigns" },
      { label: "Diffusions", href: "/diffusions", icon: "broadcasts" },
      { label: "Rendez-vous", href: "/rendez-vous", icon: "calendar" },
    ],
  },
  {
    title: "CRM",
    items: [
      { label: "Contacts", href: "/contacts", icon: "contacts" },
      { label: "Opportunités", href: "/opportunites", icon: "pipeline" },
      { label: "Tâches", href: "/taches", icon: "tasks" },
    ],
  },
  {
    title: "Studio IA",
    items: [
      { label: "Assistant de configuration", href: "/assistant", icon: "wand" },
      { label: "Agents IA", href: "/agents", icon: "agents" },
      { label: "Automatisations", href: "/automatisations", icon: "automations" },
      { label: "Base de connaissances", href: "/base-de-connaissances", icon: "knowledge" },
      { label: "Modèles", icon: "templates" },
      { label: "Médiathèque", href: "/mediatheque", icon: "media" },
      { label: "Fonctions personnalisées", href: "/fonctions", icon: "code" },
      { label: "Serveurs MCP", icon: "server" },
    ],
  },
  {
    title: "Réglages",
    items: [
      { label: "Canaux", href: "/parametres?section=channels", icon: "channels" },
      { label: "Journal des erreurs", href: "/journal", icon: "errors" },
      { label: "Paramètres", href: "/parametres", icon: "settings" },
    ],
  },
];

export function Sidebar() {
  const pathname = usePathname();
  if (isPublicPath(pathname)) return null;
  return <AdminSidebar pathname={pathname} />;
}

/**
 * Menu latéral façon Jampack.
 * - Ouvert : 270 px, logo, groupes titrés, élément actif sur fond sarcelle à 15 %.
 * - Réduit : 72 px d'icônes ; au survol il s'ouvre à 270 px PAR-DESSUS la page (la page ne bouge pas).
 *   Le bouton en haut l'épingle ouvert ou le réduit à nouveau.
 */
function AdminSidebar({ pathname }: { pathname: string }) {
  const currentSection = useSearchParams().get("section") ?? (pathname === "/parametres" ? "channels" : null);
  const { unread, errors } = useLiveCounts();
  // Menu réduit (icônes seules) : le choix est gardé dans le navigateur.
  const [collapsed, setCollapsed] = useState(false);
  const [hover, setHover] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setCollapsed(localStorage.getItem("sidebar-collapsed") === "1"), 0);
    // La barre du haut (petits écrans) peut aussi ouvrir/réduire le menu.
    const onToggle = () =>
      setCollapsed((v) => {
        localStorage.setItem("sidebar-collapsed", v ? "0" : "1");
        return !v;
      });
    window.addEventListener("sidebar-toggle", onToggle);
    return () => {
      clearTimeout(t);
      window.removeEventListener("sidebar-toggle", onToggle);
    };
  }, []);
  // Changer de page referme le menu survolé.
  useEffect(() => {
    const t = setTimeout(() => setHover(false), 0);
    return () => clearTimeout(t);
  }, [pathname]);
  const setMenu = (v: boolean) => {
    setCollapsed(v);
    setHover(false);
    localStorage.setItem("sidebar-collapsed", v ? "1" : "0");
  };
  const open = !collapsed || hover;

  return (
    // L'emplacement garde la largeur « épinglée » ; le menu lui-même peut déborder par-dessus la page au survol.
    <div className={`relative z-40 shrink-0 transition-[width] duration-200 ${collapsed ? "w-[72px]" : "w-[270px]"}`}>
      <nav
        onMouseEnter={() => collapsed && setHover(true)}
        onMouseLeave={() => setHover(false)}
        className={`absolute inset-y-0 left-0 flex flex-col overflow-hidden border-r border-zinc-200 bg-white transition-[width] duration-200 ${open ? "w-[270px]" : "w-[72px]"}`}
      >
        <div className="flex h-[65px] shrink-0 items-center justify-between pr-3 pl-[18px]">
          <Link href="/tableau-de-bord" aria-label="Stark Marketing — tableau de bord" className="shrink-0">
            {open ? (
              <Image src="/brand/logo.png" alt="Stark Marketing" width={92} height={42} priority className="h-[38px] w-auto dark:brightness-0 dark:invert" />
            ) : (
              <Image src="/brand/symbol.png" alt="Stark" width={36} height={36} priority className="h-9 w-9 dark:brightness-0 dark:invert" />
            )}
          </Link>
          {open && (
            <button
              onClick={() => setMenu(!collapsed)}
              title={collapsed ? "Garder le menu ouvert" : "Réduire le menu"}
              aria-label={collapsed ? "Garder le menu ouvert" : "Réduire le menu"}
              className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
            >
              <MenuIcon name={collapsed ? "expand" : "collapse"} size={20} />
            </button>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2 pt-2 pb-4">
          {SECTIONS.map((section, i) => (
            <div key={i} className={i ? "mt-6" : ""}>
              {section.title && (
                <p className={`h-[29px] truncate px-4 pb-2 text-sm font-medium whitespace-nowrap text-zinc-400 transition-opacity ${open ? "opacity-100" : "opacity-0"}`}>
                  {section.title}
                </p>
              )}
              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  if (!item.href) {
                    return (
                      <li
                        key={item.label}
                        title={open ? undefined : `${item.label} — bientôt`}
                        className="flex h-10 cursor-default items-center gap-3.5 rounded-lg px-4 text-base whitespace-nowrap text-zinc-400"
                      >
                        <MenuIcon name={item.icon} className="shrink-0 text-zinc-300" />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        <span className="rounded-lg bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-400">Bientôt</span>
                      </li>
                    );
                  }
                  // « Canaux » et « Paramètres » partagent la même page : on compare aussi la section.
                  const [itemPath, itemQuery] = item.href.split("?");
                  const active =
                    pathname === itemPath &&
                    (itemQuery ? currentSection === new URLSearchParams(itemQuery).get("section") : itemPath !== "/parametres" || currentSection !== "channels");
                  const badge = item.href === "/" ? unread : item.href === "/journal" ? errors : 0;
                  const badgeColor = item.href === "/journal" ? "bg-red-500" : "bg-blue-600";
                  return (
                    <li key={item.label}>
                      <Link
                        href={item.href}
                        title={open ? undefined : item.label}
                        aria-label={open ? undefined : item.label}
                        aria-current={active ? "page" : undefined}
                        className={`group relative flex h-10 items-center gap-3.5 rounded-lg px-4 text-base whitespace-nowrap transition-colors ${
                          active ? "bg-blue-600/15 text-blue-600" : "text-zinc-900 hover:text-blue-600"
                        }`}
                      >
                        <MenuIcon name={item.icon} className={`shrink-0 ${active ? "text-blue-400" : "text-[#b5b5b5] group-hover:text-blue-400"}`} />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {badge > 0 &&
                          (open ? (
                            <span className={`flex h-5 min-w-5 items-center justify-center rounded-full ${badgeColor} px-1.5 text-xs font-medium text-white`}>{badge > 99 ? "99+" : badge}</span>
                          ) : (
                            <span className={`absolute top-0.5 left-8 flex h-4 min-w-4 items-center justify-center rounded-full ${badgeColor} px-1 text-[10px] font-semibold text-white`}>
                              {badge > 99 ? "99+" : badge}
                            </span>
                          ))}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>
    </div>
  );
}

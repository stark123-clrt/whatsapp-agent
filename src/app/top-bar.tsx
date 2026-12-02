"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon, MenuIcon, type IconName } from "./icons";
import { useLiveCounts } from "./live-counts";
import { isPublicPath } from "./public-paths";
import { SECTIONS } from "./sidebar";
import { useTheme } from "./theme";

type Me = { name: string; email: string; avatar: string | null };

/** Barre du haut façon Jampack (65 px) : recherche rapide des pages, mode sombre, messages, alertes, compte. */
export function TopBar() {
  const pathname = usePathname();
  if (isPublicPath(pathname)) return null;
  return <AdminTopBar />;
}

function AdminTopBar() {
  const { unread, errors } = useLiveCounts();
  const { theme, toggle } = useTheme();
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { user?: Me } | null) => d?.user && setMe(d.user))
      .catch(() => {});
  }, []);

  return (
    <header className="sticky top-0 z-30 flex h-[65px] shrink-0 items-center gap-3 border-b border-zinc-200 bg-white px-4 sm:px-6">
      <button
        onClick={() => window.dispatchEvent(new Event("sidebar-toggle"))}
        title="Menu"
        aria-label="Ouvrir ou réduire le menu"
        className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 lg:hidden"
      >
        <Icon name="menu" size={20} />
      </button>
      <QuickSearch />
      <div className="ml-auto flex items-center gap-1">
        <IconButton label={theme === "dark" ? "Mode clair" : "Mode sombre"} onClick={toggle}>
          <Icon name={theme === "dark" ? "sun" : "moon"} size={19} />
        </IconButton>
        <IconButton label="Discussions" href="/" count={unread}>
          <Icon name="chat" size={19} />
        </IconButton>
        <NotificationsMenu count={errors} />
        <AccountMenu me={me} />
      </div>
    </header>
  );
}

function IconButton({ label, href, onClick, count = 0, danger, children }: { label: string; href?: string; onClick?: () => void; count?: number; danger?: boolean; children: React.ReactNode }) {
  const cls = "relative flex h-9 w-9 items-center justify-center rounded-full text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900";
  const badge =
    count > 0 ? (
      <span className={`absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white ${danger ? "bg-red-500" : "bg-blue-600"}`}>
        {count > 99 ? "99+" : count}
      </span>
    ) : null;
  return href ? (
    <Link href={href} title={label} aria-label={label} className={cls}>
      {children}
      {badge}
    </Link>
  ) : (
    <button onClick={onClick} title={label} aria-label={label} className={cls}>
      {children}
      {badge}
    </button>
  );
}

/** Recherche « aller à une page » : filtre les entrées du menu, Entrée ouvre la première. Raccourci « / ». */
function QuickSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const items = useMemo(() => SECTIONS.flatMap((s) => s.items.filter((i) => i.href).map((i) => ({ ...i, group: s.title ?? "Général" }))), []);
  const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const results = q.trim() ? items.filter((i) => norm(`${i.label} ${i.group}`).includes(norm(q.trim()))).slice(0, 8) : [];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === "/" && !(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable))) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => {
    setQ("");
    setOpen(false);
    input.current?.blur();
    router.push(href);
  };

  return (
    <div className="relative w-full max-w-xs">
      <Icon name="search" size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400" />
      <input
        ref={input}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setCursor(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setCursor((c) => Math.min(c + 1, results.length - 1));
          else if (e.key === "ArrowUp") setCursor((c) => Math.max(c - 1, 0));
          else if (e.key === "Enter" && results[cursor]?.href) go(results[cursor].href!);
          else if (e.key === "Escape") input.current?.blur();
        }}
        placeholder="Rechercher une page…"
        aria-label="Rechercher une page"
        className="h-9 w-full rounded-md border border-zinc-300 bg-transparent pr-9 pl-9 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-blue-600"
      />
      <kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded border border-zinc-300 px-1.5 text-[11px] text-zinc-400">/</kbd>
      {open && results.length > 0 && (
        <ul className="absolute top-full left-0 mt-1.5 w-full overflow-hidden rounded-lg border border-zinc-200 bg-white py-1 shadow-lg">
          {results.map((r, i) => (
            <li key={r.href}>
              <button
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go(r.href!)}
                className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm ${i === cursor ? "bg-blue-50 text-blue-600" : "text-zinc-800 hover:bg-zinc-50"}`}
              >
                <MenuIcon name={r.icon} size={16} className={i === cursor ? "text-blue-600" : "text-zinc-400"} />
                <span className="flex-1">{r.label}</span>
                <span className="text-xs text-zinc-400">{r.group}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Notif = { id: number; category: string; title: string; detail: string | null; contact: string | null; count: number; lastAt: number };
const NOTIF_ICON: Record<string, IconName> = { canaux: "plug", ia: "chip", campagnes: "sparkles", diffusions: "megaphone", emails: "file", systeme: "gear" };

function since(ts: number) {
  const m = Math.round((Date.now() - ts) / 60_000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  return new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Cloche : menu déroulant façon Jampack avec les problèmes à traiter (journal des erreurs). */
function NotificationsMenu({ count }: { count: number }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notif[] | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (!next) return;
    const r = await fetch("/api/errors?status=open", { cache: "no-store" }).catch(() => null);
    const d = r?.ok ? ((await r.json()) as { errors: Notif[] }) : { errors: [] };
    setItems(d.errors);
  }

  return (
    <div ref={box} className="relative">
      <button onClick={toggle} title="Notifications" aria-label="Notifications" aria-expanded={open} className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-zinc-100 hover:text-zinc-900 ${open ? "bg-zinc-100 text-zinc-900" : "text-zinc-500"}`}>
        <Icon name="bell" size={19} />
        {count > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">{count > 99 ? "99+" : count}</span>
        )}
      </button>
      {open && (
        <div className="absolute top-full right-0 z-40 mt-2 w-[360px] overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-[0_0_20px_rgba(0,0,0,0.1)]">
          <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3">
            <p className="font-medium text-zinc-900">Notifications</p>
            {count > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-600">{count} à traiter</span>}
          </div>
          <div className="max-h-[360px] overflow-y-auto">
            {items === null ? (
              <p className="px-4 py-6 text-center text-sm text-zinc-400">Chargement…</p>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                  <Icon name="checkCircle" size={22} />
                </span>
                <p className="text-sm text-zinc-500">Rien à signaler, tout fonctionne.</p>
              </div>
            ) : (
              items.slice(0, 8).map((n) => (
                <Link
                  key={n.id}
                  href="/journal"
                  onClick={() => setOpen(false)}
                  className="flex gap-3 border-b border-zinc-200 px-4 py-3 last:border-b-0 hover:bg-zinc-50"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
                    <Icon name={NOTIF_ICON[n.category] ?? "alert"} size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-zinc-900">
                      {n.title}
                      {n.contact && <span className="text-zinc-500"> · {n.contact}</span>}
                    </span>
                    {n.detail && <span className="mt-0.5 line-clamp-1 block text-xs text-zinc-500">{n.detail}</span>}
                    <span className="mt-1 block text-xs text-zinc-400">
                      {since(n.lastAt)}
                      {n.count > 1 && ` · ${n.count} fois`}
                    </span>
                  </span>
                </Link>
              ))
            )}
          </div>
          <Link href="/journal" onClick={() => setOpen(false)} className="block border-t border-zinc-200 px-4 py-2.5 text-center text-sm font-medium text-blue-600 hover:bg-zinc-50">
            Voir tout le journal
          </Link>
        </div>
      )}
    </div>
  );
}

function AccountMenu({ me }: { me: Me | null }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const initials = (me?.name || me?.email || "?")
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

  return (
    <div ref={box} className="relative ml-1">
      <button onClick={() => setOpen((v) => !v)} aria-label="Mon compte" aria-expanded={open} className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-blue-50 text-sm font-semibold text-blue-600 ring-blue-600/30 hover:ring-2">
        {me?.avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={me.avatar} alt="" className="h-full w-full object-cover" />
        ) : me ? (
          initials
        ) : (
          <Icon name="user" size={18} />
        )}
      </button>
      {open && (
        <div className="absolute top-full right-0 mt-2 w-64 rounded-lg border border-zinc-200 bg-white py-2 shadow-lg">
          <div className="border-b border-zinc-200 px-4 pb-2">
            <p className="truncate text-sm font-medium text-zinc-900">{me?.name || "Mon compte"}</p>
            <p className="truncate text-xs text-zinc-500">{me?.email}</p>
          </div>
          <Link href="/parametres?section=profile" onClick={() => setOpen(false)} className="mt-1 flex items-center gap-3 px-4 py-2 text-sm text-zinc-800 hover:bg-zinc-50">
            <Icon name="user" size={16} className="text-zinc-500" /> Mon profil
          </Link>
          <Link href="/parametres?section=general" onClick={() => setOpen(false)} className="flex items-center gap-3 px-4 py-2 text-sm text-zinc-800 hover:bg-zinc-50">
            <Icon name="gear" size={16} className="text-zinc-500" /> Paramètres
          </Link>
          <button
            onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" });
              window.location.replace("/login"); // rechargement complet : plus aucune donnée en mémoire
            }}
            className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm text-red-600 hover:bg-zinc-50"
          >
            <Icon name="logout" size={16} /> Se déconnecter
          </button>
        </div>
      )}
    </div>
  );
}

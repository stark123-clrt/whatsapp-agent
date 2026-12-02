"use client";

import type { DealPriority, StageKind } from "@/lib/deals-types";
import type { Channel } from "@/lib/db";

/** Petits éléments partagés par la page Opportunités et ses fenêtres. */

export type ContactLite = { jid: string; name: string | null; phone: string | null; channel: Channel };

const money = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", notation: "compact", maximumFractionDigits: 1 });
export const eur = (v: number) => (Math.abs(v) >= 10_000 ? compact.format(v) : money.format(v));

export const PRIORITY: Record<DealPriority, { label: string; color: string }> = {
  none: { label: "Aucune", color: "#a1a1aa" },
  low: { label: "Basse", color: "#3b82f6" },
  medium: { label: "Moyenne", color: "#f59e0b" },
  high: { label: "Haute", color: "#ef4444" },
};

export const contactName = (c: ContactLite | undefined) => (c ? (c.name ?? (c.phone ? `+${c.phone}` : "Contact")) : null);

export function StageIcon({ kind, color, size = 15 }: { kind: StageKind; color: string; size?: number }) {
  const d = kind === "won" ? "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 12l2.5 2.5 4.5-5" : kind === "lost" ? "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9l6 6M15 9l-6 6" : "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

export function Icon({ d, size = 16, className }: { d: string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d={d} />
    </svg>
  );
}

export const ICONS = {
  plus: "M12 5L12 19M5 12L19 12",
  gear: "M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065zM9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
  chat: "M4 21v-13a3 3 0 0 1 3 -3h10a3 3 0 0 1 3 3v6a3 3 0 0 1 -3 3h-9l-4 4M12 11L12 11.01M8 11L8 11.01M16 11L16 11.01",
  edit: "M4 20h4l10.5 -10.5a1.5 1.5 0 0 0 -4 -4l-10.5 10.5v4M13.5 6.5L17.5 10.5",
  dots: "M4 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M18 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
  building: "M3 21L21 21M9 8L10 8M9 12L10 12M9 16L10 16M14 8L15 8M14 12L15 12M14 16L15 16M5 21v-16a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v16",
  calendar: "M6 5h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2zM16 3L16 7M8 3L8 7M4 11L20 11M11 15L12 15M12 15L12 18",
  tag: "M7.5 8.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M4 7v3.859c0 .537 .213 1.052 .593 1.432l8.116 8.116a2.025 2.025 0 0 0 2.864 0l4.834 -4.834a2.025 2.025 0 0 0 0 -2.864l-8.117 -8.116a2.025 2.025 0 0 0 -1.431 -.593h-3.859a3 3 0 0 0 -3 3z",
  euro: "M17.2 7a6 7 0 1 0 0 10M13 10h-8m0 4h8",
  flag: "M5 5L5 21M19 5L19 14M5 5a5 5 0 0 1 7 0a5 5 0 0 0 7 0M5 14a5 5 0 0 1 7 0a5 5 0 0 0 7 0",
  search: "M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M21 21L15 15",
  filter: "M5.5 5h13a1 1 0 0 1 .5 1.5l-5 5.5l0 7l-4 -3l0 -4l-5 -5.5a1 1 0 0 1 .5 -1.5",
  kanban: "M4 4L10 4M14 4L20 4M6 8h2a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-2a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2zM16 8h2a2 2 0 0 1 2 2v2a2 2 0 0 1 -2 2h-2a2 2 0 0 1 -2 -2v-2a2 2 0 0 1 2 -2z",
  list: "M9 6L20 6M9 12L20 12M9 18L20 18M5 6L5 6.01M5 12L5 12.01M5 18L5 18.01",
  table: "M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2zM4 10L20 10M10 4L10 20",
  trend: "M3 17L9 11L13 15L21 7M14 7L21 7L21 14",
  target: "M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M7 12a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0",
  trophy: "M8 21L16 21M12 17L12 21M7 4L17 4M17 4v8a5 5 0 0 1 -10 0v-8M3 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M17 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
  coins: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M14.8 9a2 2 0 0 0 -1.8 -1h-2a2 2 0 1 0 0 4h2a2 2 0 1 1 0 4h-2a2 2 0 0 1 -1.8 -1M12 7v10",
  up: "M6 15L12 9L18 15",
  down: "M6 9L12 15L18 9",
  trash: "M4 7L20 7M10 11L10 17M14 11L14 17M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3",
  close: "M18 6L6 18M6 6L18 18",
};

export function Modal({ title, subtitle, onClose, children, footer, wide }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={onClose}>
      <div className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ${wide ? "max-w-4xl" : "max-w-xl"}`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-zinc-200 px-6 py-4">
          <div>
            <h3 className="text-lg font-medium text-zinc-800">{title}</h3>
            {subtitle && <p className="text-sm text-zinc-500">{subtitle}</p>}
          </div>
          <button onClick={onClose} aria-label="Fermer" className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
            <Icon d={ICONS.close} size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        <div className="flex items-center justify-end gap-2 border-t border-zinc-200 px-6 py-3.5">{footer}</div>
      </div>
    </div>
  );
}

export const field = "w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15";
export const label = "mb-1.5 block text-sm text-zinc-800";

"use client";

import { useId, type ReactNode } from "react";
import { Icon, type IconName } from "../icons";

/** Briques visuelles partagées par les étapes de l'assistant de configuration. */

/** Titre d'une étape : une question, et une phrase d'aide facultative. */
export function StepTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-8">
      <h1 className="text-2xl font-medium tracking-tight text-zinc-900">{title}</h1>
      {subtitle && <p className="mt-2 text-[15px] leading-relaxed text-zinc-500">{subtitle}</p>}
    </div>
  );
}

/**
 * Carte de choix : icône dans une pastille, titre, sous-titre, coche sarcelle quand elle est choisie.
 * `disabled` contient la raison affichée sous le texte (la carte reste visible, grisée).
 * `soon` ajoute le badge « Bientôt ».
 */
export function ChoiceCard({
  icon,
  title,
  text,
  active,
  disabled,
  soon,
  onClick,
}: {
  icon: IconName;
  title: string;
  text: string;
  active: boolean;
  disabled?: string;
  soon?: boolean;
  onClick: () => void;
}) {
  const off = Boolean(disabled);
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={off}
      aria-pressed={active}
      data-enter-continue
      className={`relative flex w-full items-start gap-3.5 rounded-lg border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
        active
          ? "border-blue-600 bg-blue-50"
          : off
            ? "cursor-not-allowed border-zinc-200 bg-zinc-50"
            : "border-zinc-200 bg-white hover:border-blue-300"
      }`}
    >
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
          active ? "bg-blue-600 text-white" : off ? "bg-zinc-100 text-zinc-400" : "bg-blue-600/10 text-blue-600"
        }`}
      >
        <Icon name={icon} size={20} />
      </span>
      <span className="min-w-0 flex-1 pr-6">
        <span className="flex flex-wrap items-center gap-2">
          <span className={`text-[15px] font-medium ${off ? "text-zinc-400" : "text-zinc-900"}`}>{title}</span>
          {soon && <span className="rounded-lg bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-500">Bientôt</span>}
        </span>
        <span className={`mt-0.5 block text-sm leading-snug ${off ? "text-zinc-400" : "text-zinc-500"}`}>{text}</span>
        {disabled && <span className="mt-2 block text-xs text-zinc-500">{disabled}</span>}
      </span>
      {active && (
        <span className="absolute top-3 right-3 flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-white">
          <Icon name="check" size={13} />
        </span>
      )}
    </button>
  );
}

/**
 * Fenêtre de dialogue de l'assistant, style Jampack (coins 8 px, ombre douce).
 * Mettre `autoFocus` sur un bouton du contenu ou du pied pour placer le focus à l'ouverture.
 */
export function Dialog({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  const titleId = useId();
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-lg rounded-lg bg-white shadow-[0_0_20px_rgba(0,0,0,0.1)]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-zinc-200 px-6 py-4">
          <h2 id={titleId} className="text-lg font-medium text-zinc-900">
            {title}
          </h2>
          <button onClick={onClose} aria-label="Fermer" className="-mr-1.5 rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
        <div className="flex items-center justify-end gap-2 border-t border-zinc-200 px-6 py-3.5">{footer}</div>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import type { Field } from "@/lib/automation-types";

export type Options = {
  agents: { id: number; name: string }[];
  tags: string[];
  stages: { id: number; name: string; pipeline: string }[];
  taskTypes: { id: number; name: string }[];
  eventTypes: { id: number; name: string }[];
  lists: { id: number; name: string }[];
  contacts: { jid: string; name: string; channel: string }[];
  baseUrl: string;
};

export type VarItem = { path: string; label: string; group: string };

const input = "w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm focus:border-blue-400 focus:outline-none";
const DAYS = [
  [1, "Lun"],
  [2, "Mar"],
  [3, "Mer"],
  [4, "Jeu"],
  [5, "Ven"],
  [6, "Sam"],
  [0, "Dim"],
] as const;

/** Choix « dynamiques » (agents, étapes, types…) d'un champ. */
export function choicesFor(f: Field, o: Options | null): { value: string; label: string }[] {
  if (f.options) return f.options;
  if (!o) return [];
  switch (f.type) {
    case "agent":
      return o.agents.map((a) => ({ value: String(a.id), label: a.name }));
    case "stage":
      return o.stages.map((s) => ({ value: String(s.id), label: s.pipeline ? `${s.pipeline} → ${s.name}` : s.name }));
    case "taskType":
      return o.taskTypes.map((t) => ({ value: String(t.id), label: t.name }));
    case "eventType":
      return o.eventTypes.map((t) => ({ value: String(t.id), label: t.name }));
    case "list":
      return o.lists.map((l) => ({ value: String(l.id), label: l.name }));
    default:
      return [];
  }
}

function VarMenu({ vars, onPick }: { vars: VarItem[]; onPick: (path: string) => void }) {
  const [open, setOpen] = useState(false);
  const groups = [...new Set(vars.map((v) => v.group))];
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((x) => !x)} className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[11px] text-blue-700 hover:bg-blue-50" title="Insérer une variable">
        {"{ }"} Variable
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 max-h-72 w-72 overflow-auto rounded-lg border border-zinc-200 bg-white p-1 shadow-xl">
          {groups.map((g) => (
            <div key={g}>
              <p className="px-2 pt-2 pb-1 text-[10px] font-semibold tracking-wide text-zinc-400 uppercase">{g}</p>
              {vars
                .filter((v) => v.group === g)
                .map((v) => (
                  <button
                    key={v.path}
                    type="button"
                    onClick={() => {
                      onPick(v.path);
                      setOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-blue-50"
                  >
                    <span>{v.label}</span>
                    <code className="truncate text-[10px] text-zinc-400">{`{{${v.path}}}`}</code>
                  </button>
                ))}
            </div>
          ))}
          {!vars.length && <p className="px-2 py-2 text-xs text-zinc-400">Aucune variable disponible.</p>}
        </div>
      )}
    </div>
  );
}

/** Formulaire d'un champ de bloc, selon son type. */
export function FieldInput({ f, value, onChange, options, vars }: { f: Field; value: unknown; onChange: (v: unknown) => void; options: Options | null; vars: VarItem[] }) {
  const str = value === undefined || value === null ? "" : String(value);
  const label = (
    <div className="mb-1 flex items-end justify-between gap-2">
      <label className="text-xs font-semibold text-zinc-600">
        {f.label}
        {f.required && <span className="text-red-500"> *</span>}
      </label>
      {f.vars && <VarMenu vars={vars} onPick={(p) => onChange(`${str}{{${p}}}`)} />}
    </div>
  );
  const help = f.help ? <p className="mt-1 text-[11px] text-zinc-400">{f.help}</p> : null;

  switch (f.type) {
    case "textarea":
      return (
        <div>
          {label}
          <textarea value={str} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} rows={4} className={input} />
          {help}
        </div>
      );
    case "number":
      return (
        <div>
          {label}
          <input type="number" min={0} value={str} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} placeholder={f.placeholder} className={input} />
          {help}
        </div>
      );
    case "time":
      return (
        <div>
          {label}
          <input type="time" value={str || "09:00"} onChange={(e) => onChange(e.target.value)} className={input} />
          {help}
        </div>
      );
    case "toggle":
      return (
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white px-3 py-2">
          <span className="text-sm">{f.label}</span>
          <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-blue-600" />
        </label>
      );
    case "days": {
      const days = Array.isArray(value) ? (value as number[]) : [];
      return (
        <div>
          {label}
          <div className="flex flex-wrap gap-1">
            {DAYS.map(([d, l]) => (
              <button
                key={d}
                type="button"
                onClick={() => onChange(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}
                className={`rounded-lg border px-2.5 py-1 text-xs ${days.includes(d) ? "border-blue-600 bg-blue-600 text-white" : "border-zinc-200 bg-white text-zinc-600"}`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      );
    }
    case "keyvalue": {
      const rows = Array.isArray(value) ? (value as { key: string; value: string }[]) : [];
      return (
        <div>
          {label}
          <div className="space-y-1.5">
            {rows.map((r, i) => (
              <div key={i} className="flex gap-1.5">
                <input value={r.key} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))} placeholder="Nom" className={`${input} w-2/5`} />
                <input value={r.value} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} placeholder="Valeur" className={input} />
                <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} className="px-1 text-zinc-400 hover:text-red-600" aria-label="Retirer">
                  ×
                </button>
              </div>
            ))}
            <button type="button" onClick={() => onChange([...rows, { key: "", value: "" }])} className="text-xs font-medium text-blue-700 hover:underline">
              + Ajouter un en-tête
            </button>
          </div>
        </div>
      );
    }
    case "tag":
      return (
        <div>
          {label}
          <input value={str} onChange={(e) => onChange(e.target.value)} list="auto-tags" placeholder={f.optional ? "N'importe quel tag" : "Nom du tag"} className={input} />
          <datalist id="auto-tags">
            {(options?.tags ?? []).map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          {help}
        </div>
      );
    case "select":
    case "agent":
    case "stage":
    case "taskType":
    case "eventType":
    case "list": {
      const choices = choicesFor(f, options);
      return (
        <div>
          {label}
          <select value={str} onChange={(e) => onChange(e.target.value)} className={input}>
            {(f.optional || (f.type !== "select" && !str)) && <option value="">{f.optional ? (f.emptyLabel ?? "N'importe lequel") : "Choisir…"}</option>}
            {choices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          {f.type !== "select" && !choices.length && <p className="mt-1 text-[11px] text-amber-700">Rien à choisir pour l&apos;instant : crée-en d&apos;abord dans l&apos;appli.</p>}
          {help}
        </div>
      );
    }
    default:
      return (
        <div>
          {label}
          <input value={str} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} className={input} />
          {help}
        </div>
      );
  }
}

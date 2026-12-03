"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentSettings } from "@/lib/agent-settings";
import type { Agent } from "@/lib/kb";
import type { TabId, TabProps } from "../agents/[id]/editor";

/**
 * L'agent de l'assistant, avec des `TabProps` pour afficher les onglets existants de la page agent
 * (même logique que `reload` / `update` / `saveNow` de `agents/[id]/editor.tsx`).
 * Différence : pas de bouton « Enregistrer », chaque changement est enregistré tout seul (700 ms après le dernier),
 * et ce qui attend encore part quand on quitte l'étape.
 */

export type AgentSave = "idle" | "saving" | "saved" | "error";

const JSON_HEADERS = { "Content-Type": "application/json" };
const NOTE = "Assistant de configuration";

// Les écritures sur l'agent passent l'une après l'autre, toutes étapes confondues :
// l'étape suivante relit l'agent seulement après la dernière sauvegarde de la précédente.
let writes: Promise<unknown> = Promise.resolve();
function queueWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = writes.then(task, task);
  writes = run.catch(() => {});
  return run;
}
/** Attend la fin des sauvegardes en cours. */
export const agentWritesDone = () => writes;

// Dernière sauvegarde des réglages en échec, tant qu'aucune autre ne l'a remplacée (chaque envoi contient tous les réglages).
let failedSave: { agentId: number; run: () => Promise<Agent> } | null = null;
/**
 * Avant le lancement : attend la fin des sauvegardes et retente une fois la dernière sauvegarde des réglages en échec.
 * Renvoie false si elle échoue encore : le lancement s'arrête plutôt que de partir sans ces réglages.
 */
export async function agentSavesOk(agentId: number): Promise<boolean> {
  await writes;
  if (failedSave?.agentId !== agentId) return true; // rien en échec pour cet agent
  await queueWrite(failedSave.run).catch(() => {});
  return failedSave?.agentId !== agentId;
}

async function patch(id: number, body: object): Promise<Agent> {
  const res = await fetch(`/api/agents/${id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => null)) as { agent?: Agent } | null;
  if (!res.ok || !data?.agent) throw new Error();
  return data.agent;
}

const sameSections = (a: AgentSettings, b: AgentSettings | null) => JSON.stringify(a.sections) === JSON.stringify(b?.sections);

export function useAgent(id: number | null, goTo: (t: TabId) => void = () => {}) {
  const [agent, setAgent] = useState<Agent | null>(null);
  const [settings, setSettings] = useState<AgentSettings | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState<AgentSave>("idle");
  const [toast, setToast] = useState<string | null>(null);

  const latest = useRef<AgentSettings | null>(null); // réglages affichés
  const base = useRef<AgentSettings | null>(null); // derniers réglages reçus du serveur
  const preparing = useRef(false);
  const dirty = useRef(false);
  const edits = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const notify = useCallback((m: string) => {
    setToast(m);
    setTimeout(() => setToast((t) => (t === m ? null : t)), 3500);
  }, []);

  // Le serveur a répondu : on garde son agent, et ses réglages si rien n'a changé depuis.
  const receive = useCallback((a: Agent, reset: boolean) => {
    setAgent(a);
    preparing.current = a.preparing;
    base.current = a.settings;
    if (reset || !latest.current) {
      clearTimeout(timer.current);
      dirty.current = false;
      latest.current = a.settings;
      setSettings(a.settings);
    }
  }, []);

  const reload = useCallback(
    async (reset = false) => {
      if (id === null) return;
      await agentWritesDone();
      try {
        const res = await fetch(`/api/agents/${id}`, { cache: "no-store" });
        if (res.status === 404) return setMissing(true);
        const data = (await res.json().catch(() => null)) as { agent?: Agent } | null;
        if (!res.ok || !data?.agent) throw new Error();
        receive(data.agent, reset);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    },
    [id, receive],
  );

  useEffect(() => {
    const t = setTimeout(() => void reload(), 0);
    return () => clearTimeout(t);
  }, [reload]);

  const save = useCallback(
    async (s: AgentSettings) => {
      if (id === null) return;
      clearTimeout(timer.current);
      dirty.current = false;
      const n = edits.current;
      setStatus("saving");
      try {
        const send = async () => {
          let body = s;
          // Instructions encore en rédaction : on n'écrase pas celles que l'IA vient peut-être d'enregistrer.
          if (preparing.current && sameSections(s, base.current)) {
            const res = await fetch(`/api/agents/${id}`, { cache: "no-store" });
            const fresh = res.ok ? ((await res.json()) as { agent: Agent }).agent : null;
            if (fresh) body = { ...s, sections: fresh.settings.sections };
          }
          return patch(id, { settings: body, note: NOTE });
        };
        // Suivi dans la file elle-même : l'ordre des réussites et des échecs est celui des envois.
        const tracked = async () => {
          try {
            const a = await send();
            if (failedSave?.agentId === id) failedSave = null;
            return a;
          } catch (e) {
            failedSave = { agentId: id, run: tracked };
            throw e;
          }
        };
        const saved = await queueWrite(tracked);
        const untouched = n === edits.current;
        receive(saved, untouched);
        if (untouched) setStatus("saved");
      } catch {
        dirty.current = true; // nouvel essai au prochain changement ou en quittant l'étape
        setStatus("error");
      }
    },
    [id, receive],
  );

  const update = useCallback(
    (fn: (s: AgentSettings) => AgentSettings) => {
      const cur = latest.current;
      if (!cur) return;
      const next = fn(cur);
      latest.current = next;
      setSettings(next);
      dirty.current = true;
      edits.current++;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(next), 700);
    },
    [save],
  );

  const saveNow = useCallback(
    async (s?: AgentSettings) => {
      const target = s ?? latest.current;
      if (!target) return;
      latest.current = target;
      setSettings(target);
      await save(target);
    },
    [save],
  );

  /** Modifie l'agent lui-même (nom, statut…), dans la même file que les réglages. */
  const patchAgent = useCallback(
    async (body: object) => {
      if (id === null) return false;
      try {
        const a = await queueWrite(() => patch(id, body));
        setAgent(a);
        return true;
      } catch {
        return false;
      }
    },
    [id],
  );

  // En quittant l'étape : ce qui attend encore est enregistré.
  useEffect(
    () => () => {
      if (dirty.current && latest.current) void save(latest.current);
    },
    [save],
  );

  const props: TabProps | null =
    agent && settings ? { agent, settings, update, saveNow, reload: () => reload(true), notify, goTo } : null;

  return { agent, props, missing, failed, status, toast, reload, patchAgent };
}

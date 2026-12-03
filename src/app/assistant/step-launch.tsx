"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { channelOwners, type Routing } from "@/lib/onboarding-flow";
import { Icon, type IconName } from "../icons";
import type { LaunchChannel, LaunchContext } from "./steps";
import { CHANNEL_ICON, CHANNEL_LABEL, WIDGET_HREF, detectConnections, type Connections } from "./steps-agent";
import { MISSION_CARDS } from "./steps-questions";
import { StepTitle } from "./ui";
import { agentWritesDone } from "./use-agent";
import type { StepProps } from "./wizard";

/**
 * Étape 14 : lancement. Récapitulatif, choix pour les canaux déjà gérés par un autre agent,
 * puis « Lancer mon agent IA » (bouton du cadre) : POST /api/onboarding/launch et page de l'agent.
 */

const CHANNELS: LaunchChannel[] = ["whatsapp", "instagram", "web"];

type AgentLite = { id: number; name: string; isDefault: boolean };
type Loaded = { agent: AgentLite; agents: AgentLite[]; routing: Routing; conn: Connections };

async function load(agentId: number): Promise<Loaded> {
  const get = async <T,>(url: string) => {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error();
    return (await res.json()) as T;
  };
  const [{ agents }, { routing }, conn] = await Promise.all([
    get<{ agents: AgentLite[] }>("/api/agents"),
    get<{ routing: Record<string, number | null> }>("/api/routing"),
    detectConnections(),
  ]);
  const agent = agents.find((a) => a.id === agentId);
  if (!agent) throw new Error("missing");
  // Un agent choisi qui n'existe plus : le routage retombe sur « Automatique ».
  const known = (v: number | null | undefined) => (v === null || v === undefined || v === 0 || agents.some((a) => a.id === v) ? (v ?? null) : null);
  return {
    agent,
    agents,
    routing: { whatsapp: known(routing.whatsapp), instagram: known(routing.instagram), web: known(routing.web) },
    conn,
  };
}

export function LaunchStep({ state, setCtx }: StepProps) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [give, setGive] = useState<Set<LaunchChannel>>(new Set()); // canaux confiés au nouvel agent (par défaut : aucun)
  const agentId = state.agentId;

  useEffect(() => {
    if (agentId === null) return;
    let stop = false;
    load(agentId)
      .then((d) => !stop && setData(d))
      .catch((e: unknown) => {
        if (stop) return;
        setError(
          e instanceof Error && e.message === "missing"
            ? "L'agent de l'assistant n'existe plus. Reviens à l'étape « Ton site web et ta langue » pour en créer un."
            : "Tes canaux n'ont pas pu être vérifiés. Recharge la page pour réessayer.",
        );
      });
    return () => {
      stop = true;
    };
  }, [agentId]);

  // Qui gère chaque canal connecté (null : libre, il revient au nouvel agent).
  const rows = useMemo(() => {
    if (!data) return [];
    const defaultId = data.agents.find((a) => a.isDefault)?.id ?? null;
    const owners = channelOwners(data.routing, defaultId, data.agent.id);
    return CHANNELS.filter((c) => data.conn[c]).map((c) => {
      const owner = owners[c] === null ? null : (data.agents.find((a) => a.id === owners[c]) ?? null);
      return { channel: c, owner };
    });
  }, [data]);

  const channels = useMemo(() => rows.filter((r) => r.owner === null || give.has(r.channel)).map((r) => r.channel), [rows, give]);

  // Le cadre envoie cette liste au lancement.
  useEffect(() => {
    setCtx({ launchChannels: data ? channels : null });
  }, [data, channels, setCtx]);

  const { mission, booking, bookingLink, eventTypeId } = state.answers;
  const missionTitle = MISSION_CARDS.find((m) => m.id === mission)?.title ?? "Non choisie";
  const bookingText =
    booking === "link"
      ? `Lien de réservation externe : ${bookingLink ?? ""}`
      : booking === "ai"
        ? eventTypeId
          ? "L'IA réserve pour toi, avec le type de rendez-vous déjà créé."
          : `L'IA réserve pour toi. Le type « Rendez-vous avec ${data?.agent.name ?? "ton agent"} » est créé au lancement.`
        : "Aucune réservation";

  const toggle = (c: LaunchChannel, on: boolean) =>
    setGive((g) => {
      const n = new Set(g);
      if (on) n.add(c);
      else n.delete(c);
      return n;
    });

  return (
    <>
      <StepTitle title="Prêt à lancer ton agent" subtitle="Vérifie le récapitulatif, puis lance ton agent. Tu pourras tout modifier ensuite depuis sa page." />

      {error ? (
        <p className="rounded-lg border border-zinc-200 bg-white px-5 py-4 text-sm text-red-600">{error}</p>
      ) : !data ? (
        <p className="text-sm text-zinc-500">Vérification de tes canaux…</p>
      ) : (
        <>
          <dl className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
            <Row icon="robot" label="Agent" value={data.agent.name} />
            <Row icon="spark" label="Mission" value={missionTitle} />
            <Row icon="calendar" label="Rendez-vous" value={bookingText} />
            <Row
              icon="link"
              label="Canaux"
              value={rows.length ? rows.map((r) => CHANNEL_LABEL[r.channel]).join(", ") : "Aucun canal connecté"}
            />
          </dl>

          <h2 className="mt-8 text-sm font-medium text-zinc-900">Qui répond sur tes canaux</h2>
          {rows.length === 0 ? (
            <p className="mt-2 text-sm text-zinc-500">
              Aucun canal n&apos;est connecté pour le moment.{" "}
              <a href={WIDGET_HREF} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">
                Connecter un canal
              </a>
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {rows.map(({ channel, owner }) => (
                <li key={channel} className="flex flex-wrap items-center gap-3.5 rounded-lg border border-zinc-200 bg-white p-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600/10 text-blue-600">
                    <Icon name={CHANNEL_ICON[channel]} size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-medium text-zinc-900">{CHANNEL_LABEL[channel]}</p>
                    <p className="mt-0.5 text-sm text-zinc-500">
                      {owner ? `${CHANNEL_LABEL[channel]} est déjà géré par ${owner.name}` : `Relié à ${data.agent.name} au lancement.`}
                    </p>
                  </div>
                  {owner && (
                    <div role="radiogroup" aria-label={`Qui répond sur ${CHANNEL_LABEL[channel]}`} className="flex gap-1 rounded-md bg-zinc-100 p-1">
                      <Choice active={!give.has(channel)} onClick={() => toggle(channel, false)}>
                        Laisser {owner.name}
                      </Choice>
                      <Choice active={give.has(channel)} onClick={() => toggle(channel, true)}>
                        Confier au nouvel agent
                      </Choice>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {channels.length === 0 && (
            <p className="mt-4 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
              Aucun canal ne revient à ton nouvel agent : il ne répondra à aucune nouvelle conversation. Tu pourras lui en confier un plus tard dans Agents IA, « Qui
              répond ».
            </p>
          )}

          <p className="mt-6 text-sm leading-relaxed text-zinc-500">
            Au lancement, ton agent passe en actif et le mode test est coupé : il répond à tous tes clients sur les canaux qui lui reviennent.
          </p>
        </>
      )}
    </>
  );
}

function Row({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return (
    <div className="flex items-start gap-3.5 px-5 py-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600/10 text-blue-600">
        <Icon name={icon} size={18} />
      </span>
      <div className="min-w-0">
        <dt className="text-xs text-zinc-500">{label}</dt>
        <dd className="mt-0.5 text-sm break-words text-zinc-900">{value}</dd>
      </div>
    </div>
  );
}

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={`rounded px-3 py-1.5 text-sm ${active ? "bg-white font-medium text-blue-600" : "text-zinc-600 hover:text-zinc-900"}`}
    >
      {children}
    </button>
  );
}

/** « Lancer mon agent IA » : relie les canaux, enregistre les rendez-vous, coupe le mode test, active l'agent, puis ouvre sa page. */
export async function launch({ state, channels, go }: LaunchContext) {
  if (state.agentId === null) throw new Error("Crée ton agent à l'étape « Ton site web et ta langue » avant de le lancer.");
  if (channels === null) throw new Error("Un instant : on vérifie encore tes canaux.");
  await agentWritesDone(); // les derniers réglages des étapes précédentes d'abord
  const res = await fetch("/api/onboarding/launch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ agentId: state.agentId, channels }),
  });
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new Error(data?.error ?? "Le lancement a échoué. Réessaie dans un instant.");
  go(`/agents/${state.agentId}`);
}

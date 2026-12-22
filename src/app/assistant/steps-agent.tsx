"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { FaqTab } from "../agents/[id]/tabs-b";
import { FollowupsTab, TryTab } from "../agents/[id]/tabs-c";
import { InstructionsTab } from "../agents/[id]/tabs-a";
import { Toggle } from "../agents/[id]/ui";
import type { TabId } from "../agents/[id]/editor";
import { BuildProgress } from "../agents/build-progress";
import { Icon, type IconName } from "../icons";
import { InstagramCard } from "../parametres/instagram-card";
import { WhatsAppConnection } from "../whatsapp-connection";
import type { LaunchChannel } from "./steps";
import { Section, inputClass } from "./steps-questions";
import { StepTitle } from "./ui";
import { useAgent, type AgentSave } from "./use-agent";
import type { StepProps } from "./wizard";

/** Étapes 10 à 13 de l'assistant : connecter un canal, découvrir l'agent, relances, tester. */

// ---------- Canaux connectés (partagé avec l'écran de lancement) ----------

export const CHANNEL_LABEL: Record<LaunchChannel, string> = { whatsapp: "WhatsApp", instagram: "Instagram", web: "Widget de site web" };
export const CHANNEL_ICON: Record<LaunchChannel, IconName> = { whatsapp: "chat", instagram: "instagram", web: "globe" };
export const WIDGET_HREF = "/parametres?section=channels";

export type Connections = Record<LaunchChannel, boolean>;

async function getJson<T>(url: string): Promise<T | null> {
  const res = await fetch(url, { cache: "no-store" }).catch(() => null);
  return res?.ok ? ((await res.json().catch(() => null)) as T | null) : null;
}

/** Ce qui est connecté maintenant : WhatsApp ouvert, Instagram connecté, au moins un widget. */
export async function detectConnections(): Promise<Connections> {
  const [wa, ig, widget] = await Promise.all([
    getJson<{ status?: string }>("/api/whatsapp/status"),
    getJson<{ status?: string }>("/api/instagram/status"),
    getJson<{ widgets?: unknown[] }>("/api/widget"),
  ]);
  return { whatsapp: wa?.status === "open", instagram: ig?.status === "connected", web: Boolean(widget?.widgets?.length) };
}

// ---------- Petites briques ----------

/** Indicateur discret de sauvegarde des réglages de l'agent. */
function SaveHint({ status }: { status: AgentSave }) {
  return (
    <p aria-live="polite" className="mb-4 h-4 text-right text-xs">
      {status === "saving" && <span className="text-zinc-400">Enregistrement…</span>}
      {status === "saved" && (
        <span className="inline-flex items-center gap-1 text-zinc-500">
          <Icon name="check" size={14} className="text-blue-600" />
          Enregistré
        </span>
      )}
      {status === "error" && <span className="text-red-600">Non enregistré, nouvel essai au prochain changement</span>}
    </p>
  );
}

function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="status" className="fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 rounded-md bg-zinc-900 px-4 py-2 text-sm text-white shadow-lg">
      {message}
    </div>
  );
}

/** Chargement, agent introuvable ou erreur : ce qu'on affiche tant que les onglets ne sont pas prêts. */
function AgentState({ missing, failed, onRetry }: { missing: boolean; failed: boolean; onRetry: () => void }) {
  if (missing) {
    return (
      <p className="rounded-lg border border-zinc-200 bg-white px-5 py-4 text-sm text-zinc-600">
        L&apos;agent de l&apos;assistant n&apos;existe plus. Reviens à l&apos;étape « Ton site web et ta langue » pour en créer un.
      </p>
    );
  }
  if (failed) {
    return (
      <p className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-200 bg-white px-5 py-4 text-sm text-zinc-600">
        Ton agent n&apos;a pas pu être chargé.
        <button onClick={onRetry} className="text-blue-600 hover:underline">
          Réessayer
        </button>
      </p>
    );
  }
  return <p className="text-sm text-zinc-500">Chargement de ton agent…</p>;
}

/** Les onglets de la page agent, avec l'espacement de la page agent. */
function Tabs({ children }: { children: ReactNode }) {
  return <div className="space-y-5">{children}</div>;
}

// ---------- 10. Connecter un canal ----------

type ChannelCard = { id: string; icon: IconName; title: string; text: string; soon?: boolean };

const CHANNEL_CARDS: ChannelCard[] = [
  { id: "whatsapp", icon: "chat", title: "WhatsApp", text: "Scanne un code QR avec ton téléphone : ton agent répond sur ton numéro." },
  { id: "instagram", icon: "instagram", title: "Instagram", text: "Connecte ton compte : ton agent répond aux messages privés." },
  { id: "web", icon: "globe", title: "Widget de site web", text: "Une bulle de chat sur ton site, qui répond avec ton agent." },
  { id: "messenger", icon: "chat", title: "Messenger", text: "Les messages de ta page Facebook.", soon: true },
  { id: "sms", icon: "phone", title: "SMS", text: "Les messages texte sur un numéro dédié.", soon: true },
  { id: "telegram", icon: "megaphone", title: "Telegram", text: "Les messages privés Telegram.", soon: true },
  { id: "email", icon: "note", title: "E-mail", text: "Les e-mails de tes clients.", soon: true },
];

export function ChannelStep({ state, setCtx }: StepProps) {
  const [conn, setConn] = useState<Connections | null>(null);
  const [open, setOpen] = useState<"whatsapp" | "instagram" | null>(null);

  const check = useCallback(async () => {
    const c = await detectConnections();
    setConn(c);
    setCtx({ channelConnected: c.whatsapp || c.instagram || c.web });
  }, [setCtx]);

  // Au chargement, au retour sur la page (le widget se crée dans un nouvel onglet), et pendant une connexion.
  useEffect(() => {
    const first = setTimeout(() => void check(), 0);
    const onFocus = () => void check();
    const onVisible = () => document.visibilityState === "visible" && void check();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    const poll = open ? setInterval(() => void check(), 4000) : undefined;
    return () => {
      clearTimeout(first);
      clearInterval(poll);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [check, open]);

  // Les canaux cochés à l'étape « Où tes clients t'écrivent » passent en premier.
  const today = state.answers.channelsToday ?? [];
  const cards = [...CHANNEL_CARDS].sort((a, b) => Number(today.includes(b.id)) - Number(today.includes(a.id)));

  return (
    <>
      <StepTitle title="Connecte un canal" subtitle="Ton agent répondra sur les canaux connectés. Il en faut au moins un pour continuer." />
      <div className="grid gap-3 sm:grid-cols-2">
        {cards.map((c) => {
          const id = c.id as LaunchChannel;
          const connected = !c.soon && Boolean(conn?.[id]);
          let action: ReactNode = null;
          if (c.soon) action = <span className="rounded-lg bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-500">Bientôt</span>;
          else if (connected) action = <ConnectedBadge />;
          else if (id === "web") {
            action = (
              <a href={WIDGET_HREF} target="_blank" rel="noreferrer" className="text-sm font-medium text-blue-600 hover:underline">
                Créer mon widget
              </a>
            );
          } else {
            const panel = id as "whatsapp" | "instagram";
            action = (
              <button
                type="button"
                onClick={() => setOpen(open === panel ? null : panel)}
                aria-expanded={open === panel}
                className="text-sm font-medium text-blue-600 hover:underline"
              >
                {open === panel ? "Masquer" : "Connecter"}
              </button>
            );
          }
          return (
            <div
              key={c.id}
              className={`flex items-start gap-3.5 rounded-lg border p-4 ${connected ? "border-blue-600 bg-blue-50" : c.soon ? "border-zinc-200 bg-zinc-50" : "border-zinc-200 bg-white"}`}
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  connected ? "bg-blue-600 text-white" : c.soon ? "bg-zinc-100 text-zinc-400" : "bg-blue-600/10 text-blue-600"
                }`}
              >
                <Icon name={c.icon} size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-[15px] font-medium ${c.soon ? "text-zinc-400" : "text-zinc-900"}`}>{c.title}</span>
                <span className={`mt-0.5 block text-sm leading-snug ${c.soon ? "text-zinc-400" : "text-zinc-500"}`}>{c.text}</span>
                <span className="mt-2.5 flex flex-wrap items-center gap-3">
                  {action}
                  {connected && id === "web" && (
                    <a href={WIDGET_HREF} target="_blank" rel="noreferrer" className="text-sm text-zinc-500 hover:text-blue-600 hover:underline">
                      Gérer mon widget
                    </a>
                  )}
                  {connected && id !== "web" && (
                    <button type="button" onClick={() => setOpen(open === id ? null : (id as "whatsapp" | "instagram"))} className="text-sm text-zinc-500 hover:text-blue-600 hover:underline">
                      {open === id ? "Masquer" : "Voir le compte"}
                    </button>
                  )}
                </span>
              </span>
            </div>
          );
        })}
      </div>

      {open === "whatsapp" && (
        <div className="mt-5">
          <WhatsAppConnection />
        </div>
      )}
      {open === "instagram" && (
        <div className="mt-5">
          <InstagramCard />
        </div>
      )}

      <p className="mt-5 text-sm text-zinc-500">
        {conn === null
          ? "Vérification de tes canaux…"
          : "Tu as créé ton widget dans un autre onglet ? Reviens ici : la connexion est vérifiée toute seule."}
      </p>
    </>
  );
}

function ConnectedBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2 py-0.5 text-xs font-medium text-white">
      <Icon name="check" size={12} />
      Connecté
    </span>
  );
}

// ---------- 11. Découvre ton agent ----------

export function MeetStep({ state, set }: StepProps) {
  const { agent, props, missing, failed, status, toast, reload, patchAgent } = useAgent(state.agentId);
  const [name, setName] = useState<string | null>(null); // null : le nom enregistré
  const [nameStatus, setNameStatus] = useState<"idle" | "error">("idle");
  const nameTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Première visite : la transparence est activée par défaut (une seule fois, le choix est ensuite gardé).
  // Enregistrée tout de suite, sans attendre le délai des autres changements.
  const applied = useRef(false);
  useEffect(() => {
    if (!props || applied.current || state.answers.meetSeen) return;
    applied.current = true;
    set("meetSeen", true);
    if (!props.settings.transparency) void props.saveNow({ ...props.settings, transparency: true });
  }, [props, state.answers.meetSeen, set]);

  // Le nom part 600 ms après la dernière frappe, ou tout de suite en quittant l'étape.
  const pendingName = useRef<string | null>(null);
  const sendName = useCallback(() => {
    clearTimeout(nameTimer.current);
    const v = pendingName.current;
    pendingName.current = null;
    if (v) void patchAgent({ name: v }).then((ok) => setNameStatus(ok ? "idle" : "error"));
  }, [patchAgent]);
  const rename = (v: string) => {
    setName(v);
    clearTimeout(nameTimer.current);
    pendingName.current = v.trim() ? v.trim().slice(0, 80) : null;
    if (pendingName.current) nameTimer.current = setTimeout(sendName, 600);
  };
  useEffect(() => () => sendName(), [sendName]);

  return (
    <>
      <StepTitle title="Découvre ton agent" subtitle="Voici ce que ton agent a retenu de ton site. Tout est modifiable, maintenant ou plus tard depuis sa page." />
      {!props || !agent ? (
        <AgentState missing={missing} failed={failed} onRetry={() => void reload()} />
      ) : (
        <>
          <SaveHint status={status} />
          <div className="rounded-lg border border-zinc-200 bg-white p-6">
            <Section title="Nom de l'agent" hint="Tes clients ne le voient pas : c'est le nom de l'agent dans Stark.">
              <input
                value={name ?? agent.name}
                onChange={(e) => rename(e.target.value)}
                maxLength={80}
                aria-label="Nom de l'agent"
                className={`${inputClass} sm:max-w-sm`}
              />
              {name !== null && !name.trim() && <p className="mt-1.5 text-xs text-amber-700">Donne un nom à ton agent.</p>}
              {nameStatus === "error" && <p className="mt-1.5 text-xs text-red-600">Le nom n&apos;a pas pu être enregistré.</p>}
            </Section>
            {/* Pendant la préparation seulement : ensuite, l'interrupteur de l'onglet Instructions prend le relais. */}
            {agent.preparing && (
              <Section title="Transparence">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-zinc-900">Dire aux contacts qu&apos;ils parlent à une IA</p>
                    <p className="mt-0.5 text-sm text-zinc-500">Ton agent le précise dans sa première réponse.</p>
                  </div>
                  <Toggle
                    checked={props.settings.transparency}
                    onChange={(v) => props.update((s) => ({ ...s, transparency: v }))}
                    label="Dire aux contacts qu'ils parlent à une IA"
                  />
                </div>
              </Section>
            )}
          </div>

          <div className="mt-8">
            {agent.preparing ? (
              <div className="rounded-lg border border-zinc-200 bg-white px-8 py-10">
                <BuildProgress agentId={agent.id} onDone={() => void reload(true)} doneHint="Ses instructions s'affichent." />
                <p className="mt-2 text-center text-xs text-zinc-500">Pas besoin d&apos;attendre : tu peux continuer, la préparation se termine toute seule.</p>
              </div>
            ) : (
              <Tabs>
                <InstructionsTab {...props} />
              </Tabs>
            )}
          </div>
          <Toast message={toast} />
        </>
      )}
    </>
  );
}

// ---------- 12. Relances ----------

export function FollowupsStep({ state }: StepProps) {
  const { props, missing, failed, status, toast, reload } = useAgent(state.agentId);
  return (
    <>
      <StepTitle title="Relances" subtitle="Ton agent peut relancer les contacts qui ne répondent plus. Tu peux l'activer maintenant ou plus tard." />
      {!props ? (
        <AgentState missing={missing} failed={failed} onRetry={() => void reload()} />
      ) : (
        <>
          <SaveHint status={status} />
          <Tabs>
            <FollowupsTab {...props} />
          </Tabs>
          <Toast message={toast} />
        </>
      )}
    </>
  );
}

// ---------- 13. Tester et ajuster ----------

const TEST_TABS: { id: "try" | "instructions" | "faq"; label: string; icon: IconName }[] = [
  { id: "try", label: "Essayer", icon: "chat" },
  { id: "instructions", label: "Instructions", icon: "pen" },
  { id: "faq", label: "FAQ", icon: "book" },
];

export function TestStep({ state }: StepProps) {
  const [tab, setTab] = useState<(typeof TEST_TABS)[number]["id"]>("try");
  const goTo = useCallback((t: TabId) => {
    if (t === "try" || t === "instructions" || t === "faq") setTab(t);
  }, []);
  const { agent, props, missing, failed, status, toast, reload } = useAgent(state.agentId, goTo);

  return (
    <>
      <StepTitle title="Tester et ajuster" subtitle="Écris à ton agent comme le ferait un client, puis corrige ses instructions ou sa FAQ si besoin." />
      {!props || !agent ? (
        <AgentState missing={missing} failed={failed} onRetry={() => void reload()} />
      ) : (
        <>
          <div className="flex items-end justify-between gap-4">
            <div role="tablist" aria-label="Tester et ajuster" className="flex gap-1 rounded-md bg-zinc-100 p-1">
              {TEST_TABS.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded px-3.5 py-1.5 text-sm ${
                    tab === t.id ? "bg-white font-medium text-blue-600" : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  <Icon name={t.icon} size={16} />
                  {t.label}
                </button>
              ))}
            </div>
            <SaveHint status={status} />
          </div>
          {agent.preparing && (
            <p className="mt-2 mb-4 rounded-md bg-blue-50 px-3.5 py-2.5 text-sm text-blue-900">
              La lecture de ton site continue : ses instructions et sa FAQ se complètent toutes seules.
            </p>
          )}
          <div className="mt-2">
            <Tabs>
              {tab === "try" && <TryTab {...props} />}
              {tab === "instructions" && <InstructionsTab {...props} />}
              {tab === "faq" && <FaqTab {...props} />}
            </Tabs>
          </div>
          <Toast message={toast} />
        </>
      )}
    </>
  );
}


"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { STEPS, blockedReason, setAnswer, stepsFor, type OnboardingAnswers, type OnboardingState } from "@/lib/onboarding-flow";
import { Icon } from "../icons";
import { STEP_VIEWS, type LaunchChannel } from "./steps";
import { Dialog, StepTitle } from "./ui";

/** Ce que chaque étape reçoit du cadre. */
export type StepProps = {
  state: OnboardingState;
  set: <K extends keyof OnboardingAnswers>(k: K, v: OnboardingAnswers[K]) => void;
  setAgentId: (id: number) => void;
  setCtx: (p: Partial<Ctx>) => void;
  /** Passe à l'étape suivante, comme le bouton Continuer (pour « Ignorer pour le moment », « Passer »). */
  next: () => void;
};

/**
 * État de l'écran, jamais enregistré (remis à zéro au rechargement ou en recommençant).
 * `launchChannels` : canaux à relier au nouvel agent, calculés par l'écran de lancement (null tant qu'ils ne sont pas connus).
 */
type Ctx = { sourcesPicked: number; channelConnected: boolean; launchChannels: LaunchChannel[] | null };
type SaveStatus = "idle" | "saving" | "saved" | "error";

const JSON_HEADERS = { "Content-Type": "application/json" };
const EMPTY_CTX: Ctx = { sourcesPicked: 0, channelConnected: false, launchChannels: null };

// Ce qui est sauvegardé : sert à savoir s'il reste un changement à envoyer.
const snapshot = (s: OnboardingState) => JSON.stringify({ agentId: s.agentId, step: s.step, answers: s.answers });
const hasProgress = (s: OnboardingState) => s.step !== "sector" || Object.keys(s.answers).length > 0;

/** Si l'étape enregistrée ne fait plus partie du parcours, on reprend à la plus proche avant elle. */
function normalize(s: OnboardingState): OnboardingState {
  const steps = stepsFor(s.answers);
  if (steps.includes(s.step)) return s;
  for (let i = STEPS.indexOf(s.step) - 1; i >= 0; i--) {
    if (steps.includes(STEPS[i])) return { ...s, step: STEPS[i] };
  }
  return { ...s, step: steps[0] };
}

/**
 * Cadre plein écran de l'assistant de configuration : en-tête avec la progression,
 * une étape à la fois au centre, Retour / Continuer en bas.
 * Chaque changement est enregistré 300 ms après le dernier (PUT /api/onboarding).
 */
export function Wizard({ initial }: { initial: OnboardingState }) {
  const router = useRouter();
  const [state, setState] = useState(() => normalize(initial));
  const [ctx, setCtxState] = useState<Ctx>(EMPTY_CTX);
  // Assistant déjà lancé : l'écran de fin remplace la reprise.
  const [resume, setResume] = useState(() => !initial.done && hasProgress(initial));
  const [quit, setQuit] = useState(false);
  const [dir, setDir] = useState<1 | -1>(1);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [busy, setBusy] = useState<null | "restart" | "leave" | "launch">(null);
  const [error, setError] = useState<string | null>(null);
  const [quitError, setQuitError] = useState<string | null>(null);

  const scroller = useRef<HTMLDivElement>(null);
  const saved = useRef(snapshot(initial));
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inflight = useRef<Promise<boolean> | null>(null);
  // Dernier état affiché : lu par les actions asynchrones (quitter, lancer) pour ne jamais envoyer un état périmé.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  // ---------- Sauvegarde ----------
  // Renvoie true si l'enregistrement a réussi.
  const persist = useCallback((s: OnboardingState): Promise<boolean> => {
    const snap = snapshot(s);
    const n = ++seq.current;
    setStatus("saving");
    const run = (async () => {
      try {
        const res = await fetch("/api/onboarding", {
          method: "PUT",
          headers: JSON_HEADERS,
          // L'agent n'est envoyé que s'il existe : sans lui, le serveur garde celui qu'il a déjà rattaché
          // (POST /api/agents avec `onboarding: true` le rattache dès sa création).
          body: JSON.stringify({ step: s.step, answers: s.answers, ...(s.agentId !== null ? { agentId: s.agentId } : {}) }),
        });
        if (!res.ok) throw new Error();
        // Une réponse plus ancienne qu'un envoi suivant ne doit rien écraser.
        if (n === seq.current) {
          saved.current = snap;
          setStatus("saved");
        }
        return true;
      } catch {
        if (n === seq.current) setStatus("error");
        return false;
      }
    })();
    inflight.current = run;
    return run;
  }, []);

  useEffect(() => {
    if (snapshot(state) === saved.current) return;
    const t = setTimeout(() => {
      timer.current = undefined;
      void persist(state);
    }, 300);
    timer.current = t;
    return () => clearTimeout(t);
  }, [state, persist]);

  // Envoie tout de suite ce qui attend encore (avant de quitter ou de lancer).
  const flush = async (): Promise<boolean> => {
    clearTimeout(timer.current);
    const s = stateRef.current;
    if (snapshot(s) !== saved.current) return persist(s);
    return inflight.current ?? true;
  };

  // ---------- Ce que les étapes peuvent changer ----------
  const set = useCallback(<K extends keyof OnboardingAnswers>(k: K, v: OnboardingAnswers[K]) => {
    setState((s) => normalize({ ...s, answers: setAnswer(s.answers, k, v) }));
  }, []);
  const setAgentId = useCallback((id: number) => setState((s) => ({ ...s, agentId: id })), []);
  const setCtx = useCallback((p: Partial<Ctx>) => setCtxState((c) => ({ ...c, ...p })), []);

  // ---------- Navigation ----------
  const steps = stepsFor(state.answers);
  const index = Math.max(0, steps.indexOf(state.step)); // toujours trouvée : l'état est normalisé
  const step = steps[index];
  const isLast = index === steps.length - 1;
  const view = STEP_VIEWS[step];
  const reason =
    blockedReason(step, state.answers, { agentId: state.agentId, ...ctx }) ??
    (isLast && !view.onLaunch ? "Le lancement arrive à la dernière étape." : null);
  const finished = state.done;
  const canContinue = !resume && !finished && !reason && !busy;

  const goTo = (i: number, d: 1 | -1) => {
    const target = steps[i];
    if (!target) return;
    setDir(d);
    setError(null);
    setState((s) => ({ ...s, step: target }));
    scroller.current?.scrollTo({ top: 0 });
  };

  const launch = async () => {
    const run = view.onLaunch;
    if (!run) return;
    setBusy("launch");
    setError(null);
    try {
      if (!(await flush())) throw new Error("Tes dernières réponses n'ont pas pu être enregistrées. Réessaie dans un instant.");
      await run({ state: stateRef.current, channels: ctx.launchChannels, go: (href) => router.push(href) });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Le lancement a échoué. Réessaie dans un instant.");
    } finally {
      setBusy(null);
    }
  };

  const next = () => {
    if (!canContinue) return;
    if (isLast) void launch();
    else goTo(index + 1, 1);
  };
  const back = () => {
    if (index > 0 && !busy) goTo(index - 1, -1);
  };

  const restart = async () => {
    setBusy("restart");
    setError(null);
    clearTimeout(timer.current);
    try {
      // Une sauvegarde encore en route ne doit pas défaire le « Recommencer ».
      if (inflight.current) await inflight.current;
      seq.current++;
      const res = await fetch("/api/onboarding", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ action: "restart" }) });
      const d = (await res.json().catch(() => null)) as { state?: OnboardingState } | null;
      if (!res.ok || !d?.state) throw new Error();
      saved.current = snapshot(d.state);
      setState(normalize(d.state));
      setCtxState(EMPTY_CTX);
      setDir(1);
      setResume(false);
    } catch {
      setError("Impossible de recommencer pour le moment. Réessaie dans un instant.");
    } finally {
      setBusy(null);
    }
  };

  // « Plus tard » garde tout ; « Ne plus afficher » coupe aussi l'ouverture automatique.
  const leave = async (dismiss: boolean) => {
    setBusy("leave");
    setQuitError(null);
    let ok = await flush();
    if (ok && dismiss) {
      ok = await fetch("/api/onboarding", { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify({ dismissed: true }) })
        .then((r) => r.ok)
        .catch(() => false);
    }
    if (!ok) {
      setQuitError(
        dismiss
          ? "Ton choix n'a pas pu être enregistré. Vérifie ta connexion et réessaie."
          : "Tes dernières réponses n'ont pas pu être enregistrées. Vérifie ta connexion et réessaie.",
      );
      setBusy(null);
      return;
    }
    router.push("/tableau-de-bord");
  };

  // ---------- Clavier : Entrée = Continuer, Échap ferme la fenêtre de sortie ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && quit) {
        if (!busy) setQuit(false);
        return;
      }
      if (e.key !== "Enter" || e.isComposing || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      if (quit || resume || finished || isLast) return; // le lancement se fait seulement au clic
      const t = e.target instanceof HTMLElement ? e.target : null;
      // Une carte de choix garde le focus après le clic : Entrée passe quand même à la suite.
      // Les autres boutons (Retour, Continuer…) gardent leur Entrée native.
      const card = t?.closest("[data-enter-continue]");
      // Sur une carte pas encore choisie (ou si on ne peut pas continuer), Entrée la choisit normalement.
      if (card && (card.getAttribute("aria-pressed") !== "true" || !canContinue)) return;
      if (!card && t?.closest("textarea, select, button, a, [contenteditable]:not([contenteditable='false']), [role='dialog']")) return;
      e.preventDefault();
      next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const View = view.View;
  const stepProps: StepProps = { state, set, setAgentId, setCtx, next };
  const message = error ?? (resume ? null : reason);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--page-bg)] text-zinc-800">
      {/* En-tête */}
      <header className="shrink-0 border-b border-zinc-200 bg-white">
        <div className="flex h-[65px] items-center gap-3 px-4 sm:px-6">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600/15 text-blue-600">
            <Icon name="sparkles" size={18} />
          </span>
          <p className="min-w-0 flex-1 truncate text-[15px] font-medium text-zinc-900">Assistant de configuration</p>
          <SaveBadge status={status} />
          <button
            onClick={() => {
              setQuitError(null);
              setQuit(true);
            }}
            title="Quitter l'assistant"
            aria-label="Quitter l'assistant"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
          >
            <Icon name="x" size={20} />
          </button>
        </div>
        <div className="flex items-center gap-4 px-4 pb-4 sm:px-6">
          <span className="shrink-0 text-xs font-medium text-zinc-500 tabular-nums">
            Étape {index + 1} sur {steps.length}
          </span>
          <div
            role="progressbar"
            aria-label="Progression de l'assistant"
            aria-valuemin={1}
            aria-valuemax={steps.length}
            aria-valuenow={index + 1}
            aria-valuetext={`Étape ${index + 1} sur ${steps.length}`}
            className="flex flex-1 gap-1"
          >
            {steps.map((s, i) => (
              <span key={s} className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${i <= index ? "bg-blue-600" : "bg-zinc-200"}`} />
            ))}
          </div>
        </div>
      </header>

      {/* Étape en cours (ou écran de reprise) */}
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div
          key={finished ? "done" : resume ? "resume" : step}
          className={`mx-auto w-full max-w-3xl px-6 py-10 transition duration-150 ease-out motion-reduce:transition-none starting:opacity-0 sm:py-14 ${
            dir === 1 ? "starting:translate-x-3" : "starting:-translate-x-3"
          }`}
        >
          {finished ? (
            <DoneCard
              agentHref={state.agentId !== null ? `/agents/${state.agentId}` : null}
              busy={busy === "restart"}
              error={error}
              onOpen={(href) => router.push(href)}
              onRestart={() => void restart()}
            />
          ) : resume ? (
            <ResumeCard
              position={`Étape ${index + 1} sur ${steps.length}`}
              title={view.title}
              keepsAgent={state.agentId !== null}
              busy={busy === "restart"}
              error={error}
              onResume={() => {
                setDir(1);
                setResume(false);
              }}
              onRestart={() => void restart()}
            />
          ) : View ? (
            <View {...stepProps} />
          ) : (
            <StepTitle title={view.title} subtitle={view.subtitle} />
          )}
        </div>
      </div>

      {/* Pied : Retour, raison du blocage, Continuer */}
      {!resume && !finished && (
        <footer className="shrink-0 border-t border-zinc-200 bg-white">
          <div className="mx-auto flex w-full max-w-3xl items-center gap-4 px-6 py-4">
            <button
              onClick={back}
              disabled={index === 0 || Boolean(busy)}
              className="shrink-0 rounded-md bg-[#6f6f6f] px-4 py-2 text-sm text-white hover:bg-[#5a5d61] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-[#6f6f6f]"
            >
              Retour
            </button>
            <p aria-live="polite" className={`min-w-0 flex-1 text-right text-sm ${error ? "text-red-600" : "text-zinc-500"}`}>
              {message}
            </p>
            <button
              onClick={next}
              disabled={!canContinue}
              className="shrink-0 rounded-md bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300 disabled:hover:bg-blue-300"
            >
              {isLast ? (busy === "launch" ? "Lancement…" : "Lancer mon agent IA") : "Continuer"}
            </button>
          </div>
        </footer>
      )}

      {quit && (
        <Dialog
          title="Quitter l'assistant ?"
          onClose={() => !busy && setQuit(false)}
          footer={
            <>
              <button
                onClick={() => void leave(true)}
                disabled={Boolean(busy)}
                className="mr-auto rounded-md px-2 py-2 text-sm text-zinc-500 hover:text-zinc-900 disabled:opacity-50"
              >
                Ne plus afficher
              </button>
              <button
                onClick={() => void leave(false)}
                disabled={Boolean(busy)}
                className="rounded-md bg-[#6f6f6f] px-4 py-2 text-sm text-white hover:bg-[#5a5d61] disabled:opacity-50"
              >
                Plus tard
              </button>
              <button
                autoFocus
                onClick={() => setQuit(false)}
                className="rounded-md bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Continuer
              </button>
            </>
          }
        >
          <p className="text-sm leading-relaxed text-zinc-600">
            Tes réponses sont gardées. Tu pourras reprendre là où tu t&apos;étais arrêté depuis le menu, dans Studio IA, « Assistant de configuration ».
          </p>
          <p className="mt-3 text-sm leading-relaxed text-zinc-500">« Ne plus afficher » empêche l&apos;assistant de s&apos;ouvrir tout seul.</p>
          {quitError && <p className="mt-3 text-sm text-red-600">{quitError}</p>}
        </Dialog>
      )}
    </div>
  );
}

/** Indicateur discret de sauvegarde, à droite de l'en-tête. */
function SaveBadge({ status }: { status: SaveStatus }) {
  return (
    <span aria-live="polite" className="hidden items-center gap-1.5 text-xs sm:flex">
      {status === "saving" && <span className="text-zinc-400">Enregistrement…</span>}
      {status === "saved" && (
        <span className="flex items-center gap-1 text-zinc-500">
          <Icon name="check" size={14} className="text-blue-600" />
          Enregistré
        </span>
      )}
      {status === "error" && <span className="text-red-600">Non enregistré, nouvel essai au prochain changement</span>}
    </span>
  );
}

/** Écran affiché en revenant dans un assistant déjà lancé : on ne relance pas, on ouvre l'agent ou on en configure un autre. */
function DoneCard({
  agentHref,
  busy,
  error,
  onOpen,
  onRestart,
}: {
  agentHref: string | null;
  busy: boolean;
  error: string | null;
  onOpen: (href: string) => void;
  onRestart: () => void;
}) {
  return (
    <div className="mx-auto max-w-lg rounded-lg border border-zinc-200 bg-white px-8 py-9 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-600/10 text-blue-600">
        <Icon name="rocket" size={22} />
      </span>
      <h1 className="mt-5 text-2xl font-medium tracking-tight text-zinc-900">Ton agent est lancé</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-zinc-500">Tu peux le modifier à tout moment depuis sa page, ou configurer un autre agent.</p>
      <div className="mt-7 flex flex-col gap-2.5">
        {agentHref && (
          <button
            autoFocus
            onClick={() => onOpen(agentHref)}
            disabled={busy}
            className="rounded-md bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:bg-blue-300"
          >
            Ouvrir l&apos;agent
          </button>
        )}
        <button
          onClick={onRestart}
          disabled={busy}
          className="rounded-md border border-zinc-300 bg-white px-5 py-2.5 text-sm text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
        >
          {busy ? "Un instant…" : "Configurer un autre agent"}
        </button>
      </div>
      <p className="mt-4 text-xs leading-relaxed text-zinc-500">Configurer un autre agent repart de la première question. Ton agent lancé est gardé tel quel.</p>
      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
    </div>
  );
}

/** Écran affiché en revenant dans un assistant déjà commencé. */
function ResumeCard({
  position,
  title,
  keepsAgent,
  busy,
  error,
  onResume,
  onRestart,
}: {
  position: string;
  title: string;
  keepsAgent: boolean;
  busy: boolean;
  error: string | null;
  onResume: () => void;
  onRestart: () => void;
}) {
  return (
    <div className="mx-auto max-w-lg rounded-lg border border-zinc-200 bg-white px-8 py-9 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-600/10 text-blue-600">
        <Icon name="sparkles" size={22} />
      </span>
      <h1 className="mt-5 text-2xl font-medium tracking-tight text-zinc-900">Content de te revoir</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-zinc-500">
        Tu t&apos;étais arrêté à « {title} » ({position.toLowerCase()}). Tes réponses sont gardées.
      </p>
      <div className="mt-7 flex flex-col gap-2.5">
        <button
          autoFocus
          onClick={onResume}
          disabled={busy}
          className="rounded-md bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:bg-blue-300"
        >
          Reprendre là où tu t&apos;étais arrêté
        </button>
        <button
          onClick={onRestart}
          disabled={busy}
          className="rounded-md border border-zinc-300 bg-white px-5 py-2.5 text-sm text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
        >
          {busy ? "Un instant…" : "Recommencer"}
        </button>
      </div>
      {keepsAgent && (
        <p className="mt-4 text-xs leading-relaxed text-zinc-500">
          Recommencer repart de la première question. L&apos;agent déjà créé est gardé : tu le retrouves dans Agents IA.
        </p>
      )}
      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
    </div>
  );
}

"use client";

import { Icon as UiIcon, type IconName } from "@/app/icons";

import { useCallback, useEffect, useState } from "react";
import type { Quota } from "@/lib/broadcasts";
import type { WhatsAppState } from "@/lib/whatsapp";
import { AgentActivity } from "../agent-activity";
import { InstagramCard } from "./instagram-card";
import { Sparkline, WidgetCard } from "./widget-card";

/** Section « Canaux » des paramètres : chaque canal de messagerie et sa connexion. */
export function ChannelsSection() {
  const [wa, setWa] = useState<WhatsAppState | null>(null);
  const [volume, setVolume] = useState<{ day: string; count: number }[]>([]);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [showLog, setShowLog] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/whatsapp/status", { cache: "no-store" }).catch(() => null);
    if (res?.ok) setWa(await res.json());
  }, []);

  useEffect(() => {
    const first = setTimeout(() => {
      void load();
      void fetch("/api/channels/stats", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => setVolume(d.whatsapp ?? []))
        .catch(() => {});
      void fetch("/api/broadcasts", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => setQuota(d.quota ?? null))
        .catch(() => {});
    }, 0);
    const id = setInterval(load, connecting ? 2000 : 8000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [load, connecting]);

  // Une fois connecté, la fenêtre du QR code se ferme toute seule.
  const connected = wa?.status === "open";
  useEffect(() => {
    if (connected && connecting) {
      const t = setTimeout(() => setConnecting(false), 1500);
      return () => clearTimeout(t);
    }
  }, [connected, connecting]);

  async function disconnect() {
    if (!window.confirm("Déconnecter ce numéro WhatsApp de l'appli ?\nL'agent ne recevra plus les messages jusqu'à la prochaine connexion.")) return;
    await fetch("/api/whatsapp/logout", { method: "POST" });
    void load();
  }

  const total = volume.reduce((n, v) => n + v.count, 0);
  const phone = wa?.me?.id.split(/[:@]/)[0];

  return (
    <>
      <h2 className="text-2xl font-bold">Canaux</h2>
      <p className="mt-1 text-zinc-600">WhatsApp, SMS, Instagram, Messenger et le widget de site web.</p>

      <div className="mt-6 space-y-5">
        <InstagramCard />

        <Card
          title="Instagram et Messenger (officiel)"
          description="La connexion officielle Meta, via Facebook : messages privés, réponses aux commentaires par message privé et réponses aux Stories."
          action={<SoonButton label="Connecter" />}
        >
          <Row icon="instagram" name="Meta" badge="NON CONNECTÉ" text="Pas encore connecté." />
        </Card>

        <Card
          title="WhatsApp Business API"
          description="Numéros WhatsApp officiels de Meta (Cloud API), avec modèles de messages."
          action={<SoonButton label="Connecter WhatsApp" primary />}
        >
          <p className="text-sm text-zinc-500">Aucun numéro WhatsApp Business pour l&apos;instant.</p>
        </Card>

        <Card
          title="WhatsApp Web"
          description="Associe ton WhatsApp en scannant un QR code, aucune Business API requise. Ton numéro augmente progressivement sa limite d'envoi quotidienne."
          action={
            !connected && (
              <button
                onClick={() => setConnecting(true)}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm font-medium hover:bg-zinc-50"
              >
                Connecter
              </button>
            )
          }
        >
          {connected ? (
            <>
              <div className="flex items-center gap-4">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 text-blue-700"><UiIcon name="chat" size={20} className="" /></span>
                <div className="flex-1">
                  <p className="flex items-center gap-2 font-semibold">
                    {wa?.me?.name ?? "WhatsApp"}
                    <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700">● CONNECTÉ</span>
                  </p>
                  <p className="font-mono text-sm text-zinc-500">
                    +{phone}
                    {wa?.expectedPhone === phone && <span className="ml-2 font-sans text-xs text-blue-700"><UiIcon name="lock" size={12} className="mr-1 inline-block align-[-3px]" />numéro autorisé</span>}
                  </p>
                </div>
                <button onClick={disconnect} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50">
                  Déconnecter
                </button>
              </div>
              <div className="mt-5">
                <div className="flex items-center justify-between text-xs font-semibold tracking-wide text-zinc-400 uppercase">
                  <span>Volume d&apos;envoi · 30 derniers jours</span>
                  <span className="normal-case">
                    {total} envoyé{total > 1 ? "s" : ""}
                  </span>
                </div>
                <Sparkline values={volume.map((v) => v.count)} />
              </div>
              {quota && <Warmup q={quota} />}
            </>
          ) : (
            <p className="text-sm text-zinc-500">
              {wa?.lastError && <span className="mb-1 block text-amber-700"><UiIcon name="alert" size={13} className="mr-1 inline-block align-[-3px]" />{wa.lastError}</span>}
              {wa?.status === "connecting" || wa?.status === "idle" || !wa
                ? "Préparation de la connexion…"
                : "Aucun numéro WhatsApp Web associé. Clique sur Connecter pour scanner un code QR."}
            </p>
          )}
          <button onClick={() => setShowLog(!showLog)} className="mt-4 text-xs font-medium text-zinc-500 hover:text-zinc-800">
            {showLog ? "▾ Masquer l'activité de l'agent" : "▸ Voir l'activité de l'agent"}
          </button>
          {showLog && (
            <div className="mt-3">
              <AgentActivity />
            </div>
          )}
        </Card>

        <Card title="Telegram" description="Connecte un compte Telegram pour répondre aux messages privés depuis ton propre numéro." action={<SoonButton label="Connecter" />} />

        <WidgetCard />

        <Card
          title="Compte Twilio"
          description="Pour les SMS et les numéros WhatsApp gérés via Twilio."
          action={<SoonButton label="Gérer" />}
        >
          <Row icon="key" name="Compte Twilio" badge="NON CONFIGURÉ" text="Aucun compte Twilio connecté pour l'instant." />
        </Card>

        <Card
          title="Conformité réglementaire"
          description="Requis par Twilio pour les numéros SMS/voix dans certaines régions (numéros gratuits aux États-Unis, mobiles au Royaume-Uni…)."
          action={<SoonButton label="Démarrer" />}
        >
          <Row icon="shield" name="Dossier réglementaire" badge="NON DÉMARRÉ" text="Uniquement requis pour les numéros SMS/voix réglementés." />
        </Card>

        <Card
          title="Canal personnalisé"
          description="Ton propre canal (application, CRM ou widget) : envoie les messages à un webhook et reçois les réponses de l'IA par POST."
          action={<SoonButton label="Configurer" />}
        />
      </div>

      {connecting && <ConnectModal wa={wa} onClose={() => setConnecting(false)} onChanged={load} />}
    </>
  );
}

function ConnectModal({ wa, onClose, onChanged }: { wa: WhatsAppState | null; onClose: () => void; onChanged: () => void }) {
  const [phone, setPhone] = useState(wa?.expectedPhone ? `+${wa.expectedPhone}` : "");
  const [step, setStep] = useState<"form" | "qr" | "code">("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(method: "qr" | "code") {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/whatsapp/pair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, method }),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(body.error ?? "Échec.");
    setStep(method);
    onChanged();
  }

  const code = wa?.pairingCode;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={onClose}>
      <div className="w-full max-w-md rounded-lg bg-white p-7 shadow-[0_0_20px_rgba(0,0,0,0.1)]" onMouseDown={(e) => e.stopPropagation()}>
        <h3 className="text-center text-lg font-semibold">Connecter WhatsApp Web</h3>

        {wa?.status === "open" ? (
          <p className="mt-6 text-center font-medium text-blue-700"><UiIcon name="checkCircle" size={16} className="mr-1 inline-block align-[-3px]" />Connecté !</p>
        ) : step === "form" ? (
          <>
            <label className="mt-5 block text-sm font-medium text-zinc-700">
              Numéro du compte WhatsApp
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+33 6 12 34 56 78"
                inputMode="tel"
                autoFocus
                className="mt-1.5 w-full rounded-md border border-zinc-300 px-3.5 py-2 font-mono text-sm outline-none focus:border-blue-600"
              />
            </label>
            <p className="mt-1.5 text-xs text-zinc-500">
              <UiIcon name="lock" size={13} className="mr-1 inline-block align-[-3px]" />Seul ce numéro pourra se connecter. Si un autre compte scanne, il sera déconnecté immédiatement.
            </p>
            <p className="mt-3 rounded-xl bg-zinc-50 px-3 py-2.5 text-xs text-zinc-600">
              N&apos;importe quel numéro personnel ou professionnel fonctionne, tant que WhatsApp est installé sur le téléphone. Si c&apos;est aussi ton numéro perso, garde ton agent en
              pause jusqu&apos;à ce que tu sois prêt : toute personne qui t&apos;écrit après la connexion reçoit une réponse de l&apos;IA.
            </p>
            <div className="mt-5 grid gap-2">
              <button
                onClick={() => start("qr")}
                disabled={busy || phone.replace(/\D/g, "").length < 8}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:bg-blue-300"
              >
                <UiIcon name="qr" size={15} className="mr-1 inline-block align-[-3px]" />Scanner un QR code
              </button>
              <button
                onClick={() => start("code")}
                disabled={busy || phone.replace(/\D/g, "").length < 8}
                className="rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-medium hover:bg-zinc-50 disabled:text-zinc-400"
              >
                {busy ? "Préparation…" : "Recevoir un code de connexion"}
              </button>
            </div>
          </>
        ) : step === "qr" ? (
          wa?.status === "qr" && wa.qrDataUrl ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- QR code généré (data URL) */}
              <img src={wa.qrDataUrl} alt="QR code à scanner avec WhatsApp" width={260} height={260} className="mx-auto mt-5 rounded-lg" />
              <ol className="mt-5 list-decimal space-y-1 pl-6 text-sm text-zinc-600">
                <li>Sur le téléphone du +{wa.expectedPhone}, ouvre WhatsApp.</li>
                <li>Réglages → Appareils connectés → Connecter un appareil.</li>
                <li>Scanne ce code.</li>
              </ol>
            </>
          ) : (
            <p className="mt-6 text-center text-sm text-zinc-500">Génération du QR code…</p>
          )
        ) : code ? (
          <>
            <p className="mt-6 text-center font-mono text-4xl font-bold tracking-widest">{code}</p>
            <ol className="mt-6 list-decimal space-y-1 pl-6 text-sm text-zinc-600">
              <li>Sur le téléphone du +{wa?.expectedPhone}, ouvre WhatsApp.</li>
              <li>Réglages → Appareils connectés → Connecter un appareil.</li>
              <li>Touche « Lier avec le numéro de téléphone à la place ».</li>
              <li>Saisis ce code.</li>
            </ol>
          </>
        ) : (
          <p className="mt-6 text-center text-sm text-zinc-500">Demande du code…</p>
        )}

        {error && <p className="mt-4 text-center text-sm text-red-600">{error}</p>}
        {wa?.lastError && wa.status !== "open" && <p className="mt-3 text-center text-xs text-amber-700">{wa.lastError}</p>}
        <div className="mt-6 flex justify-center gap-2">
          {step !== "form" && wa?.status !== "open" && (
            <button onClick={() => setStep("form")} className="rounded-xl px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100">
              ← Changer de méthode
            </button>
          )}
          <button onClick={onClose} className="rounded-xl px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100">
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

/** Montée en charge du numéro : limites du jour, de demain, et jours restants (comme une jauge de progression). */
function Warmup({ q }: { q: Quota }) {
  const [why, setWhy] = useState(false);
  const done = q.day >= q.totalDays;
  const bar = (v: number, max: number) => (
    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-100">
      <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.min(100, max ? (v / max) * 100 : 0)}%` }} />
    </div>
  );
  return (
    <div className="mt-5 space-y-3 border-t border-zinc-200 pt-4 text-sm">
      <div className="flex items-center justify-between">
        <span className="text-zinc-500">Montée en charge de ton numéro</span>
        <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-700">{done ? "TERMINÉE" : `JOUR ${q.day} SUR ${q.totalDays}`}</span>
      </div>
      <div>
        <div className="flex justify-between">
          <span>Messages envoyés aujourd&apos;hui</span>
          <span className="font-semibold tabular-nums">
            {q.sentToday} / {q.dailyCap}
          </span>
        </div>
        {bar(q.sentToday, q.dailyCap)}
      </div>
      <div>
        <div className="flex justify-between">
          <span>Nouveaux contacts aujourd&apos;hui</span>
          <span className="font-semibold tabular-nums">
            {q.coldToday} / {q.coldCap}
          </span>
        </div>
        {bar(q.coldToday, q.coldCap)}
      </div>
      {!done && (
        <p className="text-xs text-zinc-500">
          Limite de demain : {q.tomorrowDaily} messages / {q.tomorrowCold} nouveaux contacts · capacité maximale dans {q.totalDays - q.day} jour{q.totalDays - q.day > 1 ? "s" : ""}
        </p>
      )}
      <button onClick={() => setWhy(!why)} className="text-xs font-semibold text-blue-700 hover:underline">
        {why ? "▾" : "▸"} Pourquoi une limite ?
      </button>
      {why && (
        <div className="space-y-2 rounded-xl bg-zinc-50 px-3 py-2.5 text-xs text-zinc-600">
          <p>
            On démarre avec une petite limite d&apos;envoi quotidienne, puis on l&apos;augmente chaque jour à mesure que ton numéro gagne en réputation : c&apos;est la façon la plus
            sûre de monter en volume.
          </p>
          <p>
            <b>Messages</b> : les diffusions et leurs relances envoyées par Stark. <b>Nouveaux contacts</b> : les premiers messages à des personnes qui ne t&apos;ont encore jamais
            écrit. Les réponses de l&apos;IA à tes clients ne sont jamais limitées.
          </p>
          <p>Les messages que tu écris toi-même sur ton téléphone ne sont pas comptés, et les vraies conversations sur ce numéro l&apos;aident à progresser.</p>
        </div>
      )}
    </div>
  );
}

function Card({ title, description, action, children }: { title: string; description: string; action?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white shadow-sm">
      <div className="flex items-start justify-between gap-6 px-6 py-5">
        <div>
          <h3 className="font-semibold">{title}</h3>
          <p className="mt-1 text-sm text-zinc-500">{description}</p>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children && <div className="border-t border-zinc-200 px-6 py-5">{children}</div>}
    </section>
  );
}

function Row({ icon, name, badge, text }: { icon: IconName; name: string; badge: string; text: string }) {
  return (
    <div className="flex items-center gap-4">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-zinc-100 text-zinc-500"><UiIcon name={icon} size={20} className="" /></span>
      <div>
        <p className="flex items-center gap-2 font-semibold">
          {name}
          <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-bold text-zinc-500">● {badge}</span>
        </p>
        <p className="text-sm text-zinc-500">{text}</p>
      </div>
    </div>
  );
}

function SoonButton({ label, primary }: { label: string; primary?: boolean }) {
  return (
    <span
      title="Bientôt"
      className={`inline-flex cursor-default items-center gap-2 rounded-xl px-4 py-2 text-sm ${
        primary ? "bg-blue-100 text-blue-700" : "border border-zinc-200 text-zinc-400"
      }`}
    >
      {label} <span className="text-[11px]">· Bientôt</span>
    </span>
  );
}

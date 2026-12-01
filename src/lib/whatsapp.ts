import "server-only";
import { logError, resolveErrors } from "./error-log";

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import path from "node:path";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState as loadAuthState,
  type WASocket,
} from "baileys";
import pino from "pino";
import QRCode from "qrcode";
import { handleIncoming, onStatusUpdate } from "./agent";
import { emitAuto } from "./automation-bus";

/**
 * Connexion WhatsApp (non officielle, via WhatsApp Web) avec Baileys.
 *
 * La connexion vit dans le processus du serveur Next.js : elle fonctionne avec
 * `npm run dev` / `npm start`, pas sur un hébergement serverless.
 * La session est sauvegardée dans `.wa-auth/` pour ne pas rescanner le QR code
 * à chaque redémarrage. Ce dossier donne accès au compte : ne le partage jamais.
 */

export type WhatsAppStatus =
  | "idle" // pas encore démarré
  | "connecting" // connexion en cours
  | "qr" // en attente du scan du QR code
  | "open" // connecté
  | "closed"; // déconnecté (voir lastError)

export type WhatsAppState = {
  status: WhatsAppStatus;
  qrDataUrl: string | null;
  me: { id: string; name?: string } | null;
  lastError: string | null;
  expectedPhone?: string | null; // numéro autorisé (contrôlé à chaque connexion)
  pairingCode?: string | null; // code à saisir sur le téléphone (« Lier avec le numéro »)
};

/**
 * Efface la session WhatsApp. On vide le CONTENU du dossier sans supprimer le dossier :
 * en production c'est un volume Docker (point de montage), impossible à supprimer.
 */
async function clearSession() {
  const files = await readdir(AUTH_DIR).catch(() => [] as string[]);
  await Promise.all(files.map((f) => rm(path.join(AUTH_DIR, f), { recursive: true, force: true }).catch(() => {})));
}

// ---------- Numéro autorisé (sécurité) ----------
// Mémorisé dans data/ (volume persistant) : seul ce compte WhatsApp peut se connecter.
const SETTINGS_FILE = path.join(process.cwd(), "data", "whatsapp.json");
const digits = (v: string | null | undefined) => (v ?? "").split(/[:@]/)[0].replace(/\D/g, "");

function readExpectedPhone(): string | null {
  try {
    return (JSON.parse(readFileSync(SETTINGS_FILE, "utf8")) as { expectedPhone?: string }).expectedPhone || null;
  } catch {
    return null;
  }
}

function writeExpectedPhone(phone: string) {
  mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
  writeFileSync(SETTINGS_FILE, JSON.stringify({ expectedPhone: phone }, null, 2));
}

const AUTH_DIR = path.join(process.cwd(), ".wa-auth");
const RECONNECT_DELAY_MS = 3000;

type Store = {
  sock: WASocket | null;
  state: WhatsAppState;
  starting: Promise<void> | null;
  reconnectTimer: NodeJS.Timeout | null;
  replacedRetries?: number; // tentatives après « connexion ouverte ailleurs »
  failures?: number; // échecs de connexion d'affilée (autres raisons)
};

// On garde une seule connexion par processus, même quand Next.js recharge les
// modules en développement.
const globalForWa = globalThis as typeof globalThis & { __whatsapp?: Store };
const store: Store = (globalForWa.__whatsapp ??= {
  sock: null,
  state: { status: "idle", qrDataUrl: null, me: null, lastError: null },
  starting: null,
  reconnectTimer: null,
});

const logger = pino({ level: process.env.WA_LOG_LEVEL ?? "warn" });

function setState(patch: Partial<WhatsAppState>) {
  store.state = { ...store.state, ...patch };
}

export function getWhatsAppState(): WhatsAppState {
  return { ...store.state, expectedPhone: existsSync(SETTINGS_FILE) ? readExpectedPhone() : null };
}

export function getSocket(): WASocket | null {
  return store.state.status === "open" ? store.sock : null;
}

/** Démarre la connexion si elle n'est pas déjà active. */
export function ensureWhatsApp(): Promise<void> {
  // WHATSAPP_DISABLED=true : cette copie de l'appli ne se connecte jamais (ex. ton PC quand le serveur gère).
  if (process.env.WHATSAPP_DISABLED === "true") {
    setState({ status: "closed", lastError: "WhatsApp est désactivé sur cette installation (WHATSAPP_DISABLED=true)." });
    return Promise.resolve();
  }
  if (store.sock || store.reconnectTimer) return Promise.resolve();
  store.starting ??= connect().finally(() => {
    store.starting = null;
  });
  return store.starting;
}

/**
 * Version de WhatsApp Web annoncée à la connexion. WhatsApp refuse les versions trop anciennes (code 405) :
 * on lit la version actuelle chez WhatsApp, sinon celle publiée par Baileys, sinon celle intégrée.
 * WA_VERSION (ex. 2.3000.1056633114) permet de la forcer.
 */
// Dernière version connue de WhatsApp Web (relevée le 1er décembre 2026) : minimum annoncé à la connexion.
const KNOWN_WA_VERSION: [number, number, number] = [2, 3000, 1056633114];

async function currentWaVersion(): Promise<[number, number, number]> {
  const forced = process.env.WA_VERSION?.match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (forced) return [Number(forced[1]), Number(forced[2]), Number(forced[3])];
  const found: [number, number, number][] = [KNOWN_WA_VERSION];
  try {
    const r = await fetch("https://web.whatsapp.com/sw.js", {
      headers: { "sec-fetch-site": "none", "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36" },
      signal: AbortSignal.timeout(10_000),
    });
    const rev = (await r.text()).match(/client_revision[^0-9]{0,10}(\d{6,})/)?.[1];
    if (r.ok && rev) found.push([2, 3000, Number(rev)]);
    else console.warn(`[whatsapp] version WhatsApp Web illisible (HTTP ${r.status})`);
  } catch (err) {
    console.warn(`[whatsapp] version WhatsApp Web injoignable : ${err instanceof Error ? err.message : err}`);
  }
  const latest = await fetchLatestBaileysVersion().catch(() => null);
  if (latest?.version) found.push(latest.version as [number, number, number]);
  // La plus récente l'emporte.
  return found.sort((a, b) => b[2] - a[2])[0];
}

async function connect() {
  setState({ status: "connecting", qrDataUrl: null, lastError: null });

  const { state: auth, saveCreds } = await loadAuthState(AUTH_DIR);
  const version = await currentWaVersion();
  console.log(`[whatsapp] connexion avec la version ${version.join(".")}`);

  const sock = makeWASocket({
    auth,
    version,
    logger,
    browser: Browsers.appropriate("Chrome"),
    // Ne pas se marquer "en ligne" en permanence : le téléphone continue de
    // recevoir les notifications normalement.
    markOnlineOnConnect: false,
    syncFullHistory: false,
  });
  store.sock = sock;

  sock.ev.on("creds.update", saveCreds);

  // Tous les messages passent par l'agent qui les enregistre. Il ne répond qu'aux
  // messages reçus en direct ("notify"), pas à ceux rattrapés à la reconnexion ("append").
  sock.ev.on("messages.upsert", ({ messages, type }) => {
    for (const msg of messages) handleIncoming(sock, msg, type === "notify");
  });

  // Accusés de réception des messages envoyés : ✓ envoyé, ✓✓ distribué, ✓✓ lu.
  sock.ev.on("messages.update", (updates) => {
    for (const { key, update } of updates) {
      if (key.id && key.fromMe && typeof update.status === "number") onStatusUpdate(key.id, update.status);
    }
  });

  sock.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      setState({
        status: "qr",
        qrDataUrl: await QRCode.toDataURL(qr, { margin: 1, width: 300 }),
      });
    }

    if (connection === "open") {
      store.replacedRetries = 0;
      store.failures = 0;
      // Sécurité : seul le numéro autorisé peut se connecter. Un autre compte est déconnecté aussitôt.
      const connected = digits(sock.user?.id);
      const expected = readExpectedPhone();
      if (expected && connected && connected !== expected) {
        store.sock = null;
        await sock.logout().catch(() => sock.end(undefined));
        await clearSession();
        setState({
          status: "closed",
          qrDataUrl: null,
          pairingCode: null,
          me: null,
          lastError: `Le compte +${connected} n'est pas le numéro autorisé (+${expected}) : il a été déconnecté.`,
        });
        console.warn(`[whatsapp] compte non autorisé déconnecté (…${connected.slice(-4)})`);
        scheduleReconnect();
        return;
      }
      if (!expected && connected) writeExpectedPhone(connected); // première connexion : on mémorise le numéro
      console.log(`[whatsapp] connecté (numéro se terminant par ${connected.slice(-4)})`);
      // Tâches de fond (réponses en attente, relances) : chargées ici pour éviter une boucle d'imports.
      void import("./scheduler").then((m) => m.startScheduler());
      if (!expected && connected) emitAuto("channel_connected", null, { channel: "whatsapp" }); // nouveau numéro associé
      resolveErrors("APP-1101");
      resolveErrors("APP-1102");
      setState({
        pairingCode: null,
        status: "open",
        qrDataUrl: null,
        lastError: null,
        me: sock.user
          ? { id: sock.user.id, name: sock.user.name ?? sock.user.verifiedName }
          : null,
      });
    }

    if (connection === "close") {
      if (store.sock !== sock) return; // ancienne connexion, déjà remplacée
      store.sock = null;

      const code = (lastDisconnect?.error as { output?: { statusCode?: number } })
        ?.output?.statusCode;

      if (code === DisconnectReason.loggedOut) {
        // Déconnecté depuis le téléphone : on efface la session et on repart
        // sur un nouveau QR code.
        await clearSession();
        setState({ me: null, lastError: "Session déconnectée depuis le téléphone." });
        logError("APP-1101", { detail: "Session déconnectée depuis le téléphone." });
        emitAuto("channel_disconnected", null, { channel: "whatsapp", reason: "Session déconnectée depuis le téléphone" });
        scheduleReconnect();
      } else if (code === DisconnectReason.connectionReplaced) {
        // Session ouverte ailleurs. Cas courant : pendant une mise à jour, l'ancienne version de l'appli
        // tourne encore quelques secondes. On réessaie donc 4 fois (30 s, 1 min, 2 min, 4 min) avant d'abandonner.
        const attempt = (store.replacedRetries = (store.replacedRetries ?? 0) + 1);
        if (attempt <= 4) {
          setState({ status: "connecting", qrDataUrl: null, lastError: "Connexion ouverte ailleurs : nouvelle tentative…" });
          setTimeout(() => void ensureWhatsApp(), 30_000 * 2 ** (attempt - 1));
        } else {
          setState({ status: "closed", qrDataUrl: null, lastError: "Connexion ouverte ailleurs. Clique sur « Reconnecter »." });
          logError("APP-1102");
        }
      } else {
        // Autre refus de WhatsApp : on le note (code + message) et on réessaie. Après 3 échecs d'affilée,
        // la session enregistrée est sans doute abîmée : on l'efface pour proposer un nouveau QR code.
        const msg = lastDisconnect?.error?.message ?? "connexion fermée";
        const fails = (store.failures = (store.failures ?? 0) + 1);
        console.warn(`[whatsapp] connexion fermée (code ${code ?? "?"}, essai ${fails}) : ${msg}`);
        // 405 : version refusée par WhatsApp. Effacer la session n'y changerait rien.
        if (code === 405) {
          setState({ status: "connecting", qrDataUrl: null, lastError: "WhatsApp a refusé la version de connexion, nouvelle tentative…" });
          store.failures = Math.min(fails, 2);
          scheduleReconnect();
          return;
        }
        if (fails >= 3 && code !== DisconnectReason.restartRequired) {
          store.failures = 0;
          await clearSession();
          setState({ status: "connecting", qrDataUrl: null, me: null, lastError: `WhatsApp a refusé la session enregistrée (code ${code ?? "?"}) : un nouveau QR code va s'afficher.` });
        } else {
          setState({ status: "connecting", lastError: code === DisconnectReason.restartRequired ? null : `Connexion interrompue (code ${code ?? "?"}), nouvelle tentative…` });
        }
        scheduleReconnect();
      }
    }
  });
}

function scheduleReconnect() {
  if (store.reconnectTimer) return;
  store.reconnectTimer = setTimeout(() => {
    store.reconnectTimer = null;
    void ensureWhatsApp();
  }, RECONNECT_DELAY_MS);
}

/**
 * Prépare la connexion d'un numéro précis : il devient le seul autorisé.
 * method "code" : renvoie un code à saisir sur le téléphone (« Lier avec le numéro de téléphone »).
 */
export async function startPairing(phone: string, method: "qr" | "code"): Promise<{ code?: string }> {
  const number = digits(phone);
  if (number.length < 8 || number.length > 15) throw new Error("Numéro invalide : indique-le au format international, par exemple +33 6 12 34 56 78.");
  if (store.state.status === "open") {
    if (digits(store.state.me?.id) === number) return {};
    throw new Error("Un autre compte est déjà connecté : déconnecte-le d'abord.");
  }
  writeExpectedPhone(number);
  // Rien n'est connecté : on repart d'une session neuve (une ancienne session abîmée empêcherait le QR code).
  const old = store.sock;
  store.sock = null;
  if (store.reconnectTimer) {
    clearTimeout(store.reconnectTimer);
    store.reconnectTimer = null;
  }
  old?.end(undefined);
  if (store.starting) await store.starting.catch(() => {});
  await clearSession();
  store.failures = 0;
  setState({ status: "connecting", qrDataUrl: null, pairingCode: null, lastError: null, me: null });
  await ensureWhatsApp();
  if (method === "qr") return {};

  // Le code de connexion ne peut être demandé qu'une fois la connexion prête (QR disponible).
  for (let i = 0; i < 40 && store.state.status !== "qr"; i++) await new Promise((r) => setTimeout(r, 500));
  const sock = store.sock as WASocket | null; // remplacé par la nouvelle connexion entre-temps
  if (!sock || store.state.status !== "qr") throw new Error("WhatsApp n'est pas prêt, réessaie dans quelques secondes.");
  const raw = await sock.requestPairingCode(number);
  const code = raw.length === 8 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw;
  setState({ pairingCode: code });
  return { code };
}

/** Déconnecte le compte, supprime la session et affiche un nouveau QR code. */
export async function logoutWhatsApp() {
  const sock = store.sock;
  store.sock = null;
  if (store.reconnectTimer) {
    clearTimeout(store.reconnectTimer);
    store.reconnectTimer = null;
  }
  if (sock) {
    await sock.logout().catch(() => sock.end(undefined));
  }
  await clearSession();
  setState({ status: "idle", qrDataUrl: null, me: null, lastError: null });
  await ensureWhatsApp();
}

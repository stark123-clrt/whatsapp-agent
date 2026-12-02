import "server-only";

import { db } from "./db";

/**
 * Journal des erreurs : tout ce qui empêche l'application de faire son travail (canal déconnecté,
 * réponse IA bloquée, publication ratée…), avec un code, une catégorie et la marche à suivre.
 * Une même erreur répétée (même code + même discussion) ne crée pas de nouvelle ligne pendant 10 minutes :
 * on incrémente le compteur de la ligne existante.
 */

db.exec(`
  CREATE TABLE IF NOT EXISTS app_errors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    detail TEXT,
    jid TEXT,
    count INTEGER NOT NULL DEFAULT 1,
    first_at INTEGER NOT NULL,
    last_at INTEGER NOT NULL,
    resolved INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS app_errors_last ON app_errors (last_at DESC);
`);

export type ErrorCategory = "canaux" | "ia" | "campagnes" | "diffusions" | "emails" | "automatisations" | "systeme";

export const CATEGORY_LABEL: Record<ErrorCategory, string> = {
  canaux: "Canaux",
  ia: "Réponses IA",
  campagnes: "Campagnes",
  diffusions: "Diffusions",
  emails: "E-mails",
  automatisations: "Automatisations",
  systeme: "Système",
};

type Def = { category: ErrorCategory; title: string; fix: string; href?: string; action?: string };

export const ERROR_CODES = {
  "APP-1101": { category: "canaux", title: "WhatsApp déconnecté", fix: "Ouvre Paramètres → Canaux et scanne de nouveau le QR code avec ton téléphone.", href: "/parametres?section=channels", action: "Reconnecter" },
  "APP-1102": { category: "canaux", title: "Session WhatsApp ouverte ailleurs", fix: "WhatsApp Web a été ouvert sur un autre appareil. Ferme l'autre session puis reconnecte-toi dans Paramètres → Canaux.", href: "/parametres?section=channels", action: "Reconnecter" },
  "APP-1201": { category: "canaux", title: "Instagram demande une vérification", fix: "Instagram veut confirmer la connexion : valide-la sur ton téléphone puis reconnecte le compte dans Paramètres → Canaux.", href: "/parametres?section=channels", action: "Ouvrir" },
  "APP-1202": { category: "canaux", title: "Instagram en erreur", fix: "Le service Instagram s'est arrêté ou la connexion a échoué. Vérifie le compte dans Paramètres → Canaux.", href: "/parametres?section=channels", action: "Ouvrir" },
  "APP-3001": { category: "ia", title: "Aucun agent IA n'a répondu", fix: "Aucun agent n'est relié à ce canal. Ouvre Agents IA → Déploiement et choisis un agent pour ce canal.", href: "/agents", action: "Choisir un agent" },
  "APP-3002": { category: "ia", title: "La génération de la réponse a échoué", fix: "Le service d'IA n'a pas répondu (panne passagère ou quota). Si ça se répète, vérifie la clé Cloudflare dans Coolify.", href: "/", action: "Voir la discussion" },
  "APP-3003": { category: "ia", title: "Réponse bloquée par la protection", fix: "L'IA a écrit une réponse qui ressemblait à ses instructions internes : elle n'a pas été envoyée. Réponds toi-même et vérifie les instructions de l'agent.", href: "/", action: "Voir la discussion" },
  "APP-3004": { category: "ia", title: "Média du contact illisible", fix: "La photo, le vocal ou le document envoyé n'a pas pu être lu. Ouvre la discussion et réponds à la main.", href: "/", action: "Voir la discussion" },
  "APP-3005": { category: "ia", title: "Résumé quotidien non rédigé", fix: "L'IA n'a pas pu rédiger le résumé de la journée. Ouvre Résumés et clique sur « Réessayer ».", href: "/resumes", action: "Ouvrir les résumés" },
  "APP-3006": { category: "ia", title: "Rendez-vous non enregistré", fix: "L'IA a proposé un rendez-vous au contact mais la réservation a échoué (créneau pris entre-temps ou mal recopié). Une tâche a été créée : recontacte le client.", href: "/", action: "Voir la discussion" },
  "APP-3007": { category: "ia", title: "Fonction personnalisée en échec", fix: "Une fonction appelée par l'IA échoue de façon répétée (adresse, clé d'accès ou service en panne). Ouvre Fonctions personnalisées, lance le test de la fonction et corrige l'erreur affichée.", href: "/fonctions", action: "Ouvrir les fonctions" },
  "APP-5101": { category: "campagnes", title: "Publication Instagram échouée", fix: "Un contenu n'a pas pu être publié. Ouvre la campagne pour voir le message et relancer la publication.", href: "/campagnes", action: "Ouvrir les campagnes" },
  "APP-5102": { category: "campagnes", title: "Campagne mise en pause automatiquement", fix: "Plusieurs publications ont échoué d'affilée. Vérifie Instagram puis reprends la campagne.", href: "/campagnes", action: "Ouvrir les campagnes" },
  "APP-6101": { category: "diffusions", title: "Diffusion mise en pause automatiquement", fix: "Plusieurs envois ont échoué d'affilée. Vérifie que WhatsApp est connecté puis reprends la diffusion.", href: "/diffusions", action: "Ouvrir les diffusions" },
  "APP-7101": { category: "emails", title: "E-mail non envoyé", fix: "L'envoi d'e-mail a échoué. Vérifie SMTP_USER et SMTP_PASS (mot de passe d'application Gmail) dans Coolify.", href: "/parametres?section=profile", action: "Tester l'envoi" },
  "APP-8101": { category: "automatisations", title: "Automatisation en échec", fix: "Une étape d'automatisation a échoué. Ouvre son historique pour voir l'étape et l'erreur exacte, corrige-la puis rejoue l'exécution.", href: "/automatisations", action: "Ouvrir les automatisations" },
} satisfies Record<string, Def>;

export type ErrorCode = keyof typeof ERROR_CODES;

const DEDUPE_MS = 10 * 60_000;

/** Enregistre une erreur. Ne lève jamais : le journal ne doit pas casser ce qu'il observe. */
export function logError(code: ErrorCode, opts: { detail?: string; jid?: string | null } = {}) {
  try {
    const now = Date.now();
    const jid = opts.jid ?? null;
    const detail = opts.detail?.slice(0, 500) ?? null;
    const recent = db
      .prepare(`SELECT id FROM app_errors WHERE code = ? AND jid IS ? AND resolved = 0 AND last_at > ? ORDER BY last_at DESC LIMIT 1`)
      .get(code, jid, now - DEDUPE_MS) as { id: number } | undefined;
    if (recent) {
      db.prepare(`UPDATE app_errors SET count = count + 1, last_at = ?, detail = COALESCE(?, detail) WHERE id = ?`).run(now, detail, recent.id);
    } else {
      db.prepare(`INSERT INTO app_errors (code, detail, jid, first_at, last_at) VALUES (?, ?, ?, ?, ?)`).run(code, detail, jid, now, now);
    }
    // On garde les 2 000 dernières lignes.
    db.prepare(`DELETE FROM app_errors WHERE id NOT IN (SELECT id FROM app_errors ORDER BY last_at DESC LIMIT 2000)`).run();
  } catch {
    /* journal facultatif */
  }
}

/** L'erreur est réglée (ex. WhatsApp reconnecté) : on marque les lignes ouvertes de ce code comme résolues. */
export function resolveErrors(code: ErrorCode) {
  try {
    db.prepare(`UPDATE app_errors SET resolved = 1 WHERE code = ? AND resolved = 0`).run(code);
  } catch {
    /* rien */
  }
}

export type AppErrorRow = {
  id: number;
  code: ErrorCode;
  category: ErrorCategory;
  title: string;
  fix: string;
  href: string | null;
  action: string | null;
  detail: string | null;
  jid: string | null;
  contact: string | null;
  count: number;
  firstAt: number;
  lastAt: number;
  resolved: boolean;
};

export function listErrors(opts: { category?: string; status?: "open" | "resolved" | "all"; limit?: number } = {}): AppErrorRow[] {
  const rows = db
    .prepare(
      `SELECT e.*, c.custom_name, c.name AS chat_name, c.phone
         FROM app_errors e LEFT JOIN chats c ON c.jid = e.jid
        ORDER BY e.last_at DESC LIMIT ?`,
    )
    .all(opts.limit ?? 500) as Record<string, unknown>[];
  return rows
    .map((r) => {
      const code = r.code as ErrorCode;
      const def: Def = ERROR_CODES[code] ?? { category: "systeme", title: code, fix: "" };
      const jid = (r.jid as string | null) ?? null;
      const contact = (r.custom_name as string | null) ?? (r.chat_name as string | null) ?? (r.phone ? `+${r.phone}` : null);
      return {
        id: r.id as number,
        code,
        category: def.category,
        title: def.title,
        fix: def.fix,
        href: def.href === "/" && jid ? `/?c=${encodeURIComponent(jid)}` : (def.href ?? null),
        action: def.action ?? null,
        detail: (r.detail as string | null) ?? null,
        jid,
        contact,
        count: r.count as number,
        firstAt: r.first_at as number,
        lastAt: r.last_at as number,
        resolved: r.resolved === 1,
      };
    })
    .filter((e) => (!opts.category || e.category === opts.category) && (opts.status === "all" || !opts.status ? true : opts.status === "resolved" ? e.resolved : !e.resolved));
}

export function openErrorCount(): number {
  const r = db.prepare(`SELECT COUNT(*) AS n FROM app_errors WHERE resolved = 0 AND last_at > ?`).get(Date.now() - 7 * 86_400_000) as { n: number };
  return r.n;
}

export function setResolved(id: number | "all", resolved: boolean) {
  if (id === "all") db.prepare(`UPDATE app_errors SET resolved = 1 WHERE resolved = 0`).run();
  else db.prepare(`UPDATE app_errors SET resolved = ? WHERE id = ?`).run(resolved ? 1 : 0, id);
}

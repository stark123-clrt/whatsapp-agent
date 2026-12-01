/**
 * Bus d'événements des automatisations, sans aucune dépendance : db.ts, deals.ts, tasks.ts… y publient
 * leurs événements sans importer le moteur (pas de dépendance circulaire). Le moteur s'abonne au démarrage.
 */

export type AutoEventKind =
  | "message_in"
  | "message_out"
  | "contact_new"
  | "tag_added"
  | "tag_removed"
  | "deal_created"
  | "deal_stage"
  | "appt_booked"
  | "appt_cancelled"
  | "appt_rescheduled"
  | "task_created"
  | "task_done"
  | "channel_connected"
  | "channel_disconnected";

export type AutoEvent = { kind: AutoEventKind; jid?: string | null; data: Record<string, unknown> };

type Listener = (e: AutoEvent) => void;
const g = globalThis as unknown as { __autoListener?: Listener };

export function emitAuto(kind: AutoEventKind, jid: string | null | undefined, data: Record<string, unknown> = {}) {
  const fn = g.__autoListener;
  if (!fn) return;
  try {
    fn({ kind, jid: jid ?? null, data });
  } catch (err) {
    console.error("[automatisations]", err);
  }
}

export function onAutoEvent(fn: Listener) {
  g.__autoListener = fn;
}

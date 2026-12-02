"use client";

import { useEffect, useState } from "react";

/**
 * Compteurs affichés dans le menu et la barre du haut : messages non lus et erreurs à traiter.
 * Une seule interrogation du serveur pour toute la page, partagée entre les composants.
 */
type Counts = { status: string | null; unread: number; errors: number };

let counts: Counts = { status: null, unread: 0, errors: 0 };
const listeners = new Set<(c: Counts) => void>();
let timers: ReturnType<typeof setInterval>[] = [];

const publish = (patch: Partial<Counts>) => {
  counts = { ...counts, ...patch };
  listeners.forEach((l) => l(counts));
};

const loadChats = () =>
  fetch("/api/chats", { cache: "no-store" })
    .then((r) => r.json())
    .then((d: { whatsapp: string; chats: { unread: number }[] }) => publish({ status: d.whatsapp, unread: d.chats.reduce((n, c) => n + c.unread, 0) }))
    .catch(() => publish({ status: null, unread: 0 }));

const loadErrors = () =>
  fetch("/api/errors?count=1", { cache: "no-store" })
    .then((r) => r.json())
    .then((d: { open: number }) => publish({ errors: d.open ?? 0 }))
    .catch(() => {});

function start() {
  loadChats();
  loadErrors();
  timers = [setInterval(loadChats, 4000), setInterval(loadErrors, 30_000)];
}
function stop() {
  timers.forEach(clearInterval);
  timers = [];
}

export function useLiveCounts(): Counts {
  // Toujours 0 au premier affichage (comme côté serveur), puis les vraies valeurs.
  const [value, setValue] = useState<Counts>({ status: null, unread: 0, errors: 0 });
  useEffect(() => {
    listeners.add(setValue);
    if (listeners.size === 1) setTimeout(start, 0);
    else setTimeout(() => setValue(counts), 0);
    return () => {
      listeners.delete(setValue);
      if (listeners.size === 0) stop();
    };
  }, []);
  return value;
}

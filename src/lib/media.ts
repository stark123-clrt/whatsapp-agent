import "server-only";

import { db } from "./db";

/**
 * Médiathèque de l'espace de travail : les fichiers (images, vidéos, GIF, audio, PDF) appartiennent à l'espace,
 * pas à un agent. Chaque fichier est attribué à un ou plusieurs agents, qui l'envoient tout seuls quand la
 * situation décrite se présente. Supprimer un agent retire seulement son attribution : le fichier reste.
 * Fichiers sur le disque : data/media/.
 */

db.exec(`
  CREATE TABLE IF NOT EXISTS media_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file TEXT NOT NULL,
    mime TEXT NOT NULL,
    original_name TEXT NOT NULL,
    size INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL,
    when_to_send TEXT NOT NULL DEFAULT '',
    group_name TEXT,
    caption TEXT,
    max_sends INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS media_agents (
    media_id INTEGER NOT NULL,
    agent_id INTEGER NOT NULL,
    PRIMARY KEY (media_id, agent_id)
  );
  CREATE TABLE IF NOT EXISTS media_sends (
    media_id INTEGER NOT NULL,
    jid TEXT NOT NULL,
    ts INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS media_sends_by_chat ON media_sends(media_id, jid);
`);

// Reprise des anciens médias rangés dans chaque agent (table agent_media) : même numéro, même fichier.
{
  const old = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'agent_media'`).get();
  if (old) {
    const rows = db.prepare(`SELECT * FROM agent_media ORDER BY id`).all() as {
      id: number; agent_id: number; file: string; mime: string; name: string; when_to_send: string; created_at: number;
    }[];
    if (rows.length) {
      db.exec("BEGIN");
      try {
        for (const r of rows) {
          const taken = db.prepare(`SELECT 1 FROM media_items WHERE id = ?`).get(r.id);
          const res = db
            .prepare(
              `INSERT INTO media_items (${taken ? "" : "id, "}file, mime, original_name, title, when_to_send, created_at, updated_at) VALUES (${taken ? "" : "?, "}?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(...(taken ? [] : [r.id]), r.file, r.mime, r.name, r.name.replace(/\.[^.]+$/, ""), r.when_to_send, r.created_at, r.created_at);
          db.prepare(`INSERT OR IGNORE INTO media_agents (media_id, agent_id) VALUES (?, ?)`).run(Number(res.lastInsertRowid), r.agent_id);
        }
        db.exec(`DELETE FROM agent_media`);
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    }
  }
}

export type MediaKind = "image" | "gif" | "video" | "audio" | "pdf" | "file";

export type MediaItem = {
  id: number;
  file: string;
  mime: string;
  originalName: string;
  size: number;
  kind: MediaKind;
  title: string;
  whenToSend: string;
  group: string | null;
  caption: string | null;
  maxSends: number;
  agentIds: number[];
  sent: number; // nombre total d'envois
  createdAt: number;
  updatedAt: number;
};

export type MediaInput = {
  title: string;
  whenToSend: string;
  group: string | null;
  caption: string | null;
  maxSends: number;
  agentIds: number[];
};

type Row = {
  id: number; file: string; mime: string; original_name: string; size: number; title: string; when_to_send: string;
  group_name: string | null; caption: string | null; max_sends: number; created_at: number; updated_at: number;
};

export function mediaKind(mime: string): MediaKind {
  if (mime === "image/gif") return "gif";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime === "application/pdf") return "pdf";
  return "file";
}

function toItem(r: Row): MediaItem {
  const agentIds = (db.prepare(`SELECT agent_id FROM media_agents WHERE media_id = ? ORDER BY agent_id`).all(r.id) as { agent_id: number }[]).map(
    (a) => a.agent_id,
  );
  const sent = (db.prepare(`SELECT COUNT(*) AS n FROM media_sends WHERE media_id = ?`).get(r.id) as { n: number }).n;
  return {
    id: r.id,
    file: r.file,
    mime: r.mime,
    originalName: r.original_name,
    size: r.size,
    kind: mediaKind(r.mime),
    title: r.title,
    whenToSend: r.when_to_send,
    group: r.group_name,
    caption: r.caption,
    maxSends: r.max_sends,
    agentIds,
    sent,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/** Nettoie ce qui vient d'un formulaire. */
export function cleanMediaInput(raw: Partial<Record<keyof MediaInput, unknown>>, fallbackTitle = ""): MediaInput {
  const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
  const ids = Array.isArray(raw.agentIds) ? raw.agentIds : String(raw.agentIds ?? "").split(",");
  return {
    title: text(raw.title, 120) || fallbackTitle.slice(0, 120),
    whenToSend: text(raw.whenToSend, 500),
    group: text(raw.group, 60) || null,
    caption: text(raw.caption, 500) || null,
    maxSends: Math.min(20, Math.max(1, Math.round(Number(raw.maxSends) || 1))),
    agentIds: [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))],
  };
}

export function listMedia(): MediaItem[] {
  return (db.prepare(`SELECT * FROM media_items ORDER BY created_at DESC, id DESC`).all() as Row[]).map(toItem);
}

export function getMedia(id: number): MediaItem | null {
  const r = db.prepare(`SELECT * FROM media_items WHERE id = ?`).get(id) as Row | undefined;
  return r ? toItem(r) : null;
}

export function mediaGroups(): string[] {
  return (db.prepare(`SELECT DISTINCT group_name AS g FROM media_items WHERE group_name IS NOT NULL ORDER BY g COLLATE NOCASE`).all() as { g: string }[]).map(
    (r) => r.g,
  );
}

function setAgents(mediaId: number, agentIds: number[]) {
  db.prepare(`DELETE FROM media_agents WHERE media_id = ?`).run(mediaId);
  const known = new Set((db.prepare(`SELECT id FROM agents`).all() as { id: number }[]).map((a) => a.id));
  for (const a of agentIds) if (known.has(a)) db.prepare(`INSERT OR IGNORE INTO media_agents (media_id, agent_id) VALUES (?, ?)`).run(mediaId, a);
}

export function createMedia(file: { file: string; mime: string; originalName: string; size: number }, input: MediaInput): MediaItem {
  const now = Date.now();
  const res = db
    .prepare(
      `INSERT INTO media_items (file, mime, original_name, size, title, when_to_send, group_name, caption, max_sends, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(file.file, file.mime, file.originalName, file.size, input.title, input.whenToSend, input.group, input.caption, input.maxSends, now, now);
  const id = Number(res.lastInsertRowid);
  setAgents(id, input.agentIds);
  return getMedia(id)!;
}

export function updateMedia(id: number, input: Partial<MediaInput>): MediaItem | null {
  const m = getMedia(id);
  if (!m) return null;
  db.prepare(`UPDATE media_items SET title = ?, when_to_send = ?, group_name = ?, caption = ?, max_sends = ?, updated_at = ? WHERE id = ?`).run(
    input.title || m.title,
    input.whenToSend ?? m.whenToSend,
    input.group !== undefined ? input.group : m.group,
    input.caption !== undefined ? input.caption : m.caption,
    input.maxSends ?? m.maxSends,
    Date.now(),
    id,
  );
  if (input.agentIds) setAgents(id, input.agentIds);
  return getMedia(id);
}

/** Supprime le média de l'espace ; renvoie le nom du fichier à effacer du disque. */
export function deleteMedia(id: number): string | null {
  const m = db.prepare(`SELECT file FROM media_items WHERE id = ?`).get(id) as { file: string } | undefined;
  db.prepare(`DELETE FROM media_agents WHERE media_id = ?`).run(id);
  db.prepare(`DELETE FROM media_sends WHERE media_id = ?`).run(id);
  db.prepare(`DELETE FROM media_items WHERE id = ?`).run(id);
  return m?.file ?? null;
}

// ---------- Côté agent ----------

/** Médias attribués à un agent. */
export function mediaForAgent(agentId: number): MediaItem[] {
  return (
    db
      .prepare(`SELECT m.* FROM media_items m JOIN media_agents a ON a.media_id = m.id WHERE a.agent_id = ? ORDER BY m.group_name, m.id`)
      .all(agentId) as Row[]
  ).map(toItem);
}

export function linkMediaToAgent(mediaId: number, agentId: number) {
  db.prepare(`INSERT OR IGNORE INTO media_agents (media_id, agent_id) VALUES (?, ?)`).run(mediaId, agentId);
}

export function unlinkMediaFromAgent(mediaId: number, agentId: number) {
  db.prepare(`DELETE FROM media_agents WHERE media_id = ? AND agent_id = ?`).run(mediaId, agentId);
}

/** Agent supprimé : ses attributions disparaissent, les fichiers restent dans la médiathèque. */
export function unlinkAgent(agentId: number) {
  db.prepare(`DELETE FROM media_agents WHERE agent_id = ?`).run(agentId);
}

export function sendsInChat(mediaId: number, jid: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM media_sends WHERE media_id = ? AND jid = ?`).get(mediaId, jid) as { n: number }).n;
}

/** Médias qu'un agent peut encore envoyer dans cette discussion (limite d'envois par contact). */
export function sendableMedia(agentId: number, jid: string | null): MediaItem[] {
  const all = mediaForAgent(agentId);
  return jid ? all.filter((m) => sendsInChat(m.id, jid) < m.maxSends) : all;
}

export function recordMediaSend(mediaId: number, jid: string) {
  db.prepare(`INSERT INTO media_sends (media_id, jid, ts) VALUES (?, ?, ?)`).run(mediaId, jid, Date.now());
}

export const KIND_LABEL: Record<MediaKind, string> = { image: "Image", gif: "GIF", video: "Vidéo", audio: "Audio", pdf: "PDF", file: "Fichier" };

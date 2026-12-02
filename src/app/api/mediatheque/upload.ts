import "server-only";

import { writeFile } from "node:fs/promises";
import path from "node:path";
import { MEDIA_DIR } from "@/lib/db";
import { createMedia, type MediaInput } from "@/lib/media";

export const MAX_MEDIA_BYTES = 32 * 1024 * 1024;
const ALLOWED = /^(image|video|audio)\//;

export class UploadError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Enregistre un fichier envoyé par formulaire dans data/media et l'ajoute à la médiathèque. */
export async function saveUpload(file: FormDataEntryValue | null | undefined, input: MediaInput) {
  if (!(file instanceof File)) throw new UploadError("Aucun fichier.");
  if (file.size > MAX_MEDIA_BYTES) throw new UploadError("Fichier trop lourd (32 Mo max).", 413);
  if (!ALLOWED.test(file.type) && file.type !== "application/pdf") throw new UploadError("Image, vidéo, GIF, audio ou PDF uniquement.");
  const ext = (path.extname(file.name).slice(1).toLowerCase().replace(/\W/g, "") || "bin").slice(0, 8);
  const name = `lib-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  await writeFile(path.join(MEDIA_DIR, name), Buffer.from(await file.arrayBuffer()));
  return createMedia(
    { file: name, mime: file.type, originalName: file.name.slice(0, 120), size: file.size },
    { ...input, title: input.title || file.name.replace(/\.[^.]+$/, "").slice(0, 120) },
  );
}

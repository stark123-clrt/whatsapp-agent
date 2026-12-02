"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon, type IconName } from "../icons";

type Kind = "image" | "gif" | "video" | "audio" | "pdf" | "file";
type Media = {
  id: number;
  mime: string;
  originalName: string;
  size: number;
  kind: Kind;
  title: string;
  whenToSend: string;
  group: string | null;
  caption: string | null;
  maxSends: number;
  agentIds: number[];
  sent: number;
  createdAt: number;
};
type AgentLite = { id: number; name: string; status: "active" | "paused"; updatedAt: number };
type Data = { media: Media[]; groups: string[]; agents: AgentLite[] };

const KIND: Record<Kind, { label: string; icon: IconName }> = {
  image: { label: "Image", icon: "image" },
  gif: { label: "GIF", icon: "image" },
  video: { label: "Vidéo", icon: "film" },
  audio: { label: "Audio", icon: "music" },
  pdf: { label: "PDF", icon: "file" },
  file: { label: "Fichier", icon: "file" },
};
const MAX_BYTES = 32 * 1024 * 1024;
const ACCEPT = "image/*,video/*,audio/*,application/pdf";
const input = "w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-zinc-400";

const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);
const ago = (ts: number) => {
  const d = Math.floor((Date.now() - ts) / 86_400_000);
  return d <= 0 ? "aujourd'hui" : d === 1 ? "hier" : `il y a ${d} j`;
};
const kindOf = (mime: string): Kind =>
  mime === "image/gif" ? "gif" : mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : mime === "application/pdf" ? "pdf" : "file";

export function MediaLibraryClient() {
  const [data, setData] = useState<Data | null>(null);
  const [agentFilter, setAgentFilter] = useState<string>("all");
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Media | "new" | null>(null);
  const [viewing, setViewing] = useState<Media | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/mediatheque", { cache: "no-store" });
    if (r.ok) setData(await r.json());
  }, []);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  const agentName = useMemo(() => new Map(data?.agents.map((a) => [a.id, a.name]) ?? []), [data]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.media ?? []).filter(
      (m) =>
        (agentFilter === "all" || (agentFilter === "none" ? m.agentIds.length === 0 : m.agentIds.includes(Number(agentFilter)))) &&
        (groupFilter === "all" || (groupFilter === "none" ? !m.group : m.group === groupFilter)) &&
        (!q || [m.title, m.whenToSend, m.group ?? "", m.originalName].some((t) => t.toLowerCase().includes(q))),
    );
  }, [data, agentFilter, groupFilter, query]);

  // Regroupe l'affichage par groupe (les médias sans groupe à la fin).
  const sections = useMemo(() => {
    const by = new Map<string, Media[]>();
    for (const m of shown) by.set(m.group ?? "", [...(by.get(m.group ?? "") ?? []), m]);
    return [...by.entries()].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b, "fr")));
  }, [shown]);

  async function remove(m: Media) {
    const who = m.agentIds.length ? ` Il ne sera plus envoyé par ${m.agentIds.length > 1 ? `les ${m.agentIds.length} agents` : "l'agent"} qui l'utilise${m.agentIds.length > 1 ? "nt" : ""}.` : "";
    if (!window.confirm(`Supprimer « ${m.title} » de la médiathèque ?${who} Les messages déjà envoyés restent dans les discussions.`)) return;
    const r = await fetch(`/api/mediatheque/${m.id}`, { method: "DELETE" });
    if (r.ok) {
      setToast("Média supprimé.");
      void load();
    }
  }

  const total = data?.media.length ?? 0;
  const orphans = data?.media.filter((m) => !m.agentIds.length).length ?? 0;

  return (
    <main className="min-h-full px-8 py-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-3xl font-bold tracking-tight">Médiathèque</h1>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">IA</span>
          </div>
          <p className="mt-1 max-w-2xl text-zinc-500">
            Tous vos médias au même endroit. Importez-les une fois, puis attribuez-les aux agents qui doivent les envoyer : l&apos;IA les envoie d&apos;elle-même
            quand la situation décrite se présente.
          </p>
        </div>
        <button onClick={() => setEditing("new")} className="flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
          <Icon name="plus" size={16} /> Ajouter un média
        </button>
      </div>

      {data && total > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-xs">
            <Icon name="search" size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un média…" className={`${input} pl-9`} />
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
            Afficher
            <select value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)} className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm font-normal tracking-normal text-zinc-800 normal-case">
              <option value="all">Tous les agents</option>
              {data.agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
              {orphans > 0 && <option value="none">Sans agent ({orphans})</option>}
            </select>
          </label>
          {data.groups.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {[["all", "Tous les groupes"], ...data.groups.map((g) => [g, g]), ...(data.media.some((m) => !m.group) ? [["none", "Sans groupe"]] : [])].map(([v, l]) => (
                <button
                  key={v}
                  onClick={() => setGroupFilter(v)}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${groupFilter === v ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"}`}
                >
                  {l}
                </button>
              ))}
            </div>
          )}
          <span className="ml-auto text-sm text-zinc-500">
            {shown.length} média{shown.length > 1 ? "s" : ""}
          </span>
        </div>
      )}

      {!data ? (
        <p className="mt-10 text-sm text-zinc-400">Chargement…</p>
      ) : total === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-2xl border border-zinc-200 bg-white px-6 py-16 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <Icon name="sparkles" size={30} />
          </span>
          <p className="mt-4 text-lg font-semibold">Aucun média pour le moment</p>
          <p className="mt-1 max-w-md text-sm text-zinc-500">
            Téléchargez des images, vidéos, GIF, audios ou PDF et indiquez au bot quand envoyer chacun d&apos;eux.
          </p>
          <button onClick={() => setEditing("new")} className="mt-5 flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
            <Icon name="plus" size={16} /> Ajouter un média
          </button>
        </div>
      ) : shown.length === 0 ? (
        <p className="mt-10 text-center text-sm text-zinc-500">Aucun média ne correspond à ces filtres.</p>
      ) : (
        sections.map(([group, items]) => (
          <section key={group || "_"} className="mt-7">
            {(sections.length > 1 || group) && (
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-700">
                <Icon name="hash" size={14} className="text-zinc-400" />
                {group || "Sans groupe"}
                <span className="font-normal text-zinc-400">· {items.length}</span>
              </h2>
            )}
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((m) => (
                <li key={m.id} className="flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white">
                  <button onClick={() => setViewing(m)} className="relative flex h-40 items-center justify-center bg-zinc-100" aria-label={`Voir ${m.title}`}>
                    {m.kind === "image" || m.kind === "gif" ? (
                      // eslint-disable-next-line @next/next/no-img-element -- fichier servi par l'API
                      <img src={`/api/mediatheque/${m.id}`} alt={m.title} className="h-full w-full object-cover" loading="lazy" />
                    ) : m.kind === "video" ? (
                      <video src={`/api/mediatheque/${m.id}#t=0.5`} className="h-full w-full object-cover" preload="metadata" muted />
                    ) : (
                      <Icon name={KIND[m.kind].icon} size={36} className="text-zinc-400" />
                    )}
                    <span className="absolute top-2 left-2 rounded-md bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold text-zinc-700 shadow-sm">{KIND[m.kind].label}</span>
                  </button>
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 truncate font-semibold" title={m.title}>
                        {m.title}
                      </p>
                      <div className="flex shrink-0 gap-1">
                        <button onClick={() => setEditing(m)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label="Modifier">
                          <Icon name="pen" size={15} />
                        </button>
                        <button onClick={() => remove(m)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600" aria-label="Supprimer">
                          <Icon name="trash" size={15} />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-zinc-400">
                      {fmtSize(m.size)} · ajouté {ago(m.createdAt)}
                    </p>
                    <p className="mt-2.5 text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">Quand l&apos;envoyer</p>
                    <p className="line-clamp-2 text-sm text-zinc-700">{m.whenToSend || "—"}</p>
                    {m.caption && (
                      <p className="mt-1.5 line-clamp-2 text-xs text-zinc-500 italic">
                        <Icon name="chat" size={12} className="mr-1 inline text-zinc-400" />« {m.caption} »
                      </p>
                    )}
                    <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
                      {m.agentIds.length ? (
                        m.agentIds.map((id) => (
                          <Link key={id} href={`/agents/${id}?tab=media`} className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 hover:bg-blue-100">
                            {agentName.get(id) ?? `Agent ${id}`}
                          </Link>
                        ))
                      ) : (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">Aucun agent — jamais envoyé</span>
                      )}
                      <span className="ml-auto text-xs text-zinc-400" title="Nombre maximum d'envois au même contact">
                        {m.sent} envoi{m.sent > 1 ? "s" : ""} · max {m.maxSends}/contact
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      {editing && data && (
        <MediaModal
          media={editing === "new" ? null : editing}
          agents={data.agents}
          groups={data.groups}
          defaultAgent={agentFilter !== "all" && agentFilter !== "none" ? Number(agentFilter) : null}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null);
            setToast(msg);
            void load();
          }}
        />
      )}
      {viewing && <Viewer media={viewing} onClose={() => setViewing(null)} />}
      {toast && <div className="fixed right-6 bottom-6 z-50 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm text-white shadow-lg">{toast}</div>}
    </main>
  );
}

function Viewer({ media, onClose }: { media: Media; onClose: () => void }) {
  const src = `/api/mediatheque/${media.id}`;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={onClose}>
      <div className="max-h-full w-full max-w-3xl overflow-auto rounded-lg bg-white p-4 shadow-[0_0_20px_rgba(0,0,0,0.1)]" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="truncate font-semibold">{media.title}</p>
          <button onClick={onClose} className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100" aria-label="Fermer">
            ✕
          </button>
        </div>
        {media.kind === "image" || media.kind === "gif" ? (
          // eslint-disable-next-line @next/next/no-img-element -- fichier servi par l'API
          <img src={src} alt={media.title} className="mx-auto max-h-[70vh] rounded-lg" />
        ) : media.kind === "video" ? (
          <video src={src} controls className="mx-auto max-h-[70vh] rounded-lg" />
        ) : media.kind === "audio" ? (
          <audio src={src} controls className="w-full" />
        ) : (
          <iframe src={src} title={media.title} className="h-[70vh] w-full rounded-lg border border-zinc-200" />
        )}
        <p className="mt-3 text-xs text-zinc-400">Fichier d&apos;origine : {media.originalName}</p>
      </div>
    </div>
  );
}

function MediaModal({
  media,
  agents,
  groups,
  defaultAgent,
  onClose,
  onSaved,
}: {
  media: Media | null;
  agents: AgentLite[];
  groups: string[];
  defaultAgent: number | null;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [agentIds, setAgentIds] = useState<number[]>(media?.agentIds ?? (defaultAgent ? [defaultAgent] : agents.length === 1 ? [agents[0].id] : []));
  const [agentQuery, setAgentQuery] = useState("");
  const [sort, setSort] = useState<"recent" | "name" | "live">("recent");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [title, setTitle] = useState(media?.title ?? "");
  const [when, setWhen] = useState(media?.whenToSend ?? "");
  const [group, setGroup] = useState(media?.group ?? "");
  const [caption, setCaption] = useState(media?.caption ?? "");
  const [maxSends, setMaxSends] = useState(String(media?.maxSends ?? 1));
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const list = useMemo(() => {
    const q = agentQuery.trim().toLowerCase();
    const l = agents.filter((a) => !q || a.name.toLowerCase().includes(q));
    if (sort === "name") return [...l].sort((a, b) => a.name.localeCompare(b.name, "fr"));
    if (sort === "live") return [...l].sort((a, b) => Number(b.status === "active") - Number(a.status === "active") || b.updatedAt - a.updatedAt);
    return [...l].sort((a, b) => b.updatedAt - a.updatedAt);
  }, [agents, agentQuery, sort]);

  function pick(f: File | undefined) {
    setError(null);
    if (!f) return;
    if (!/^(image|video|audio)\//.test(f.type) && f.type !== "application/pdf") return setError("Image, vidéo, GIF, audio ou PDF uniquement.");
    if (f.size > MAX_BYTES) return setError("Fichier trop lourd (32 Mo max).");
    setFile(f);
    setPreview(f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
    if (!title.trim()) setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, 120));
  }

  async function save() {
    setError(null);
    if (!agentIds.length) return setError("Choisis au moins un agent.");
    if (!media && !file) return setError("Choisis le fichier à envoyer.");
    if (!title.trim()) return setError("Donne un titre au média.");
    if (!when.trim()) return setError("Indique quand le bot doit envoyer ce fichier.");
    setBusy(true);
    const fields = { title, whenToSend: when, group, caption, maxSends: Number(maxSends) || 1, agentIds };
    let res: Response;
    if (media) {
      res = await fetch(`/api/mediatheque/${media.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fields) });
    } else {
      const form = new FormData();
      form.append("file", file!);
      for (const [k, v] of Object.entries(fields)) form.append(k, Array.isArray(v) ? v.join(",") : String(v));
      res = await fetch("/api/mediatheque", { method: "POST", body: form });
    }
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(body.error ?? "Échec de l'enregistrement.");
    onSaved(media ? "Média modifié." : "Média ajouté.");
  }

  const kind = file ? KIND[kindOf(file.type)] : media ? KIND[media.kind] : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col rounded-lg bg-white shadow-[0_0_20px_rgba(0,0,0,0.1)]" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b border-zinc-200 px-6 py-5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Icon name="image" size={20} />
          </span>
          <div className="flex-1">
            <h2 className="text-lg font-medium text-zinc-800">{media ? "Modifier le média" : "Ajouter un média"}</h2>
            <p className="text-sm text-zinc-500">Indiquez au bot quand envoyer ce fichier dans une conversation.</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100" aria-label="Fermer">
            ✕
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto px-6 py-5">
          <div>
            <Label required>Ajouter aux agents</Label>
            {agents.length === 0 ? (
              <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-3 text-sm text-zinc-500">
                Aucun agent pour l&apos;instant. <Link href="/agents" className="font-medium text-blue-700 hover:underline">Créer un agent</Link>
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Icon name="search" size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400" />
                    <input value={agentQuery} onChange={(e) => setAgentQuery(e.target.value)} placeholder="Rechercher des agents…" className={`${input} pl-9`} />
                  </div>
                  <div className="flex rounded-xl border border-zinc-200 p-0.5 text-xs">
                    {(
                      [
                        ["recent", "Récent"],
                        ["name", "Nom"],
                        ["live", "En ligne d'abord"],
                      ] as const
                    ).map(([v, l]) => (
                      <button key={v} onClick={() => setSort(v)} className={`rounded-lg px-2.5 py-1.5 font-medium ${sort === v ? "bg-blue-50 text-blue-700" : "text-zinc-500 hover:text-zinc-800"}`}>
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
                <ul className="mt-2 max-h-40 divide-y divide-zinc-100 overflow-y-auto rounded-xl border border-zinc-200">
                  {list.map((a) => {
                    const on = agentIds.includes(a.id);
                    return (
                      <li key={a.id}>
                        <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-zinc-50">
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={() => setAgentIds(on ? agentIds.filter((x) => x !== a.id) : [...agentIds, a.id])}
                            className="h-4 w-4 accent-blue-600"
                          />
                          <span className="flex-1 truncate text-sm font-medium">{a.name}</span>
                          <span className="text-xs text-zinc-400">{ago(a.updatedAt)}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${a.status === "active" ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`}
                          >
                            ● {a.status === "active" ? "En ligne" : "En pause"}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                  {list.length === 0 && <li className="px-3 py-2.5 text-sm text-zinc-400">Aucun agent trouvé.</li>}
                </ul>
                <p className="mt-1.5 text-xs text-zinc-500">Sélectionnez les agents autorisés à envoyer ce média. Vous pourrez en ajouter d&apos;autres plus tard.</p>
              </>
            )}
          </div>

          <div>
            <Label required={!media}>Fichier média</Label>
            <input ref={picker} type="file" accept={ACCEPT} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
            {file || media ? (
              <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50/60 p-3">
                {preview || (media && !file && (media.kind === "image" || media.kind === "gif")) ? (
                  // eslint-disable-next-line @next/next/no-img-element -- aperçu du fichier
                  <img src={preview ?? `/api/mediatheque/${media!.id}`} alt="" className="h-14 w-14 rounded-lg object-cover" />
                ) : (
                  <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-white text-zinc-500">
                    <Icon name={kind?.icon ?? "file"} size={22} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{file?.name ?? media?.originalName}</p>
                  <p className="text-xs text-zinc-500">
                    {kind?.label} · {fmtSize(file?.size ?? media?.size ?? 0)}
                  </p>
                </div>
                {!media && (
                  <button onClick={() => picker.current?.click()} className="rounded-lg px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-100">
                    Changer
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => picker.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  pick(e.dataTransfer.files?.[0]);
                }}
                className={`flex w-full flex-col items-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
                  dragging ? "border-blue-500 bg-blue-50" : "border-zinc-300 hover:border-blue-500 hover:bg-blue-50/40"
                }`}
              >
                <Icon name="clip" size={24} className="text-zinc-400" />
                <span className="text-sm font-semibold text-zinc-800">Choisir une image, une vidéo, un GIF, un audio ou un PDF</span>
                <span className="text-xs text-zinc-500">ou glissez-le ici · 32 Mo max</span>
              </button>
            )}
          </div>

          <div>
            <Label required>Titre</Label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="ex. Photo du menu" className={input} />
          </div>

          <div>
            <Label required>Quand le bot doit-il envoyer ceci ?</Label>
            <textarea value={when} onChange={(e) => setWhen(e.target.value)} rows={3} maxLength={500} placeholder="Décrivez la situation" className={input} />
            <p className="mt-1 text-xs text-zinc-500">Décrivez la situation, ex. « quand un client demande à voir le menu ».</p>
          </div>

          <div>
            <Label>Groupe</Label>
            <input value={group} onChange={(e) => setGroup(e.target.value)} list="media-groups" maxLength={60} placeholder="ex. Photos de résultats" className={input} />
            <datalist id="media-groups">
              {groups.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
            <p className="mt-1 text-xs text-zinc-500">Optionnel. Choisissez un groupe existant ou saisissez un nouveau nom.</p>
          </div>

          <div>
            <Label>Que doit dire le bot lors de l&apos;envoi ? (optionnel)</Label>
            <textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={2} maxLength={500} placeholder="Je t'envoie une courte note vocale." className={input} />
            <p className="mt-1 text-xs text-zinc-500">Laissez vide pour laisser le bot formuler le message, ou écrivez une indication qu&apos;il reformulera.</p>
          </div>

          <div>
            <Label>Nombre max. d&apos;envois par conversation</Label>
            <input type="number" min={1} max={20} value={maxSends} onChange={(e) => setMaxSends(e.target.value)} className={`${input} max-w-32`} />
            <p className="mt-1 text-xs text-zinc-500">Nombre de fois où le bot peut envoyer ce fichier au même contact. Par défaut : 1.</p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-zinc-200 px-6 py-4">
          {error && <p className="mr-auto text-sm text-red-600">{error}</p>}
          <button onClick={onClose} className="rounded-md bg-[#6f6f6f] px-4 py-2 text-sm text-white hover:bg-[#5a5d61]">
            Annuler
          </button>
          <button onClick={save} disabled={busy} className="rounded-md bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:bg-blue-300">
            {busy ? "Enregistrement…" : media ? "Enregistrer" : "Ajouter le média"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Label({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <p className="mb-1.5 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
      {children}
      {required && <span className="text-red-500"> *</span>}
    </p>
  );
}

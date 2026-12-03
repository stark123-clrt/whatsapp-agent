"use client";

import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { briefFor, roleFor } from "@/lib/onboarding-flow";
import { BuildProgress } from "../agents/build-progress";
import { LANGS } from "../agents/new-agent-modal";
import { Icon } from "../icons";
import { Section, inputClass } from "./steps-questions";
import { ChoiceCard, StepTitle } from "./ui";
import type { StepProps } from "./wizard";

/**
 * Étape 8 : site web et langue. C'est elle qui crée l'agent, en pause.
 * Deux sources possibles : la base de connaissances existante (pages prêtes copiées, jamais déplacées)
 * ou un nouveau site et des documents (même parcours que « Nouvel agent »).
 * Une fois l'agent créé, revenir ici permet seulement d'AJOUTER des sources à ce même agent.
 */

type KbPage = { id: number; url: string; title: string | null; status: string };
type KbSource = { id: number; agentId: number | null; kind: "site" | "document"; name: string; pages: KbPage[] };
type Kb = { sources: KbSource[]; agents: { id: number; name: string }[] };
type AgentInfo = { id: number; name: string; language: string; preparing: boolean };
type Doc = { name: string; text: string };
type Mode = "existing" | "new";
type Group = { source: KbSource; owner: string; pages: KbPage[] };

const JSON_HEADERS = { "Content-Type": "application/json" };
const MAX_SITE_PAGES = 25;
const DEFAULT_SITE_PAGES = 15;
const MAX_COPY = 200;
const MAX_DOCS = 10;

// Les libellés de LANGS commencent par un drapeau : l'assistant n'affiche pas d'emoji.
const LANGUAGES = LANGS.map(([code, label]) => [code, label.replace(/^\S+\s+/, "")] as const);

const secondaryButton =
  "inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-md border border-zinc-300 bg-white px-4 text-sm text-zinc-700 hover:border-blue-600 hover:text-blue-600 disabled:cursor-not-allowed disabled:border-zinc-200 disabled:text-zinc-400";
const primaryButton =
  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300 disabled:hover:bg-blue-300";

const shortUrl = (u: string) => u.replace(/^https?:\/\//, "").replace(/\/$/, "");

async function fetchJson<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  return { ok: res.ok, status: res.status, data };
}

export function WebsiteStep({ state, setAgentId, setCtx }: StepProps) {
  const [kb, setKb] = useState<Kb | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [agent, setAgent] = useState<AgentInfo | null>(null);
  const [agentLost, setAgentLost] = useState(false);
  const [agentError, setAgentError] = useState(false);
  const [pagesFound, setPagesFound] = useState<number | undefined>(undefined);
  const [adding, setAdding] = useState(false);

  // Formulaire des sources
  const [mode, setMode] = useState<Mode | null>(null); // null : choix par défaut selon ce qui existe
  const [selected, setSelected] = useState<Set<number> | null>(null); // null : tout coché
  const [query, setQuery] = useState("");
  const [website, setWebsite] = useState("");
  const [site, setSite] = useState<string | null>(null);
  const [pages, setPages] = useState<string[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [finding, setFinding] = useState(false);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [language, setLanguage] = useState("fr");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const agentId = agentLost ? null : state.agentId;

  const loadKb = useCallback(async () => {
    try {
      const { ok, data } = await fetchJson<Kb>("/api/kb");
      if (!ok) throw new Error();
      setKb({ sources: data.sources ?? [], agents: data.agents ?? [] });
      setLoadError(null);
    } catch {
      setLoadError("Ta base de connaissances n'a pas pu être chargée. Recharge la page pour réessayer.");
    }
  }, []);

  // Chargement : la base de connaissances, et l'agent s'il existe déjà (retour sur l'étape).
  useEffect(() => {
    const t = setTimeout(() => void loadKb(), 0);
    return () => clearTimeout(t);
  }, [loadKb]);
  useEffect(() => {
    if (state.agentId === null) return;
    let stop = false;
    void fetchJson<{ agent?: AgentInfo }>(`/api/agents/${state.agentId}`)
      .then(({ ok, status, data }) => {
        if (stop) return;
        if (status === 404) setAgentLost(true);
        else if (ok && data.agent) {
          const a = data.agent;
          setAgent({ id: a.id, name: a.name, language: a.language, preparing: a.preparing });
          setLanguage(a.language);
        } else throw new Error();
      })
      .catch(() => !stop && setAgentError(true));
    return () => {
      stop = true;
    };
  }, [state.agentId]);

  // ---------- Ce que contient la base ----------
  const ownSources = useMemo(() => (kb && agentId !== null ? kb.sources.filter((s) => s.agentId === agentId) : []), [kb, agentId]);
  const ownPageCount = ownSources.reduce((n, s) => n + s.pages.length, 0);
  const groups = useMemo<Group[]>(() => {
    if (!kb) return [];
    const known = new Set(ownSources.flatMap((s) => s.pages.map((p) => p.url)));
    const agentName = new Map(kb.agents.map((a) => [a.id, a.name]));
    return kb.sources
      .filter((s) => s.agentId === null || s.agentId !== agentId)
      .map((s) => ({
        source: s,
        owner: s.agentId === null ? "Bibliothèque commune" : `Agent « ${agentName.get(s.agentId) ?? "sans nom"} »`,
        pages: s.pages.filter((p) => p.status === "ready" && !known.has(p.url)),
      }))
      .filter((g) => g.pages.length > 0);
  }, [kb, ownSources, agentId]);
  const allIds = useMemo(() => groups.flatMap((g) => g.pages.map((p) => p.id)), [groups]);
  const chosenIds = selected ?? new Set(allIds);
  const hasLibrary = allIds.length > 0;
  const activeMode: Mode = mode ?? (hasLibrary && agentId === null ? "existing" : "new");

  // ---------- Ce qui sera envoyé ----------
  const useSite = website.trim() !== "" && (pages === null || picked.size > 0);
  const siteCount = useSite ? (pages === null ? DEFAULT_SITE_PAGES : picked.size) : 0;
  const pickedCount = activeMode === "existing" ? chosenIds.size : siteCount + docs.length;

  // Le cadre bloque Continuer tant qu'il n'y a ni agent ni source.
  const sourcesPicked = agentId !== null ? ownPageCount : pickedCount;
  useEffect(() => {
    setCtx({ sourcesPicked });
  }, [sourcesPicked, setCtx]);

  const missing =
    activeMode === "existing"
      ? chosenIds.size === 0
        ? "Coche au moins une page."
        : chosenIds.size > MAX_COPY
          ? `Choisis ${MAX_COPY} pages au maximum.`
          : null
      : !website.trim() && docs.length === 0
        ? "Indique l'adresse de ton site ou ajoute un document."
        : !useSite && docs.length === 0
          ? "Coche au moins une page ou ajoute un document."
          : null;

  // ---------- Actions ----------
  async function discover(): Promise<{ site: string; pages: string[] } | null> {
    const { ok, data } = await fetchJson<{ site: string; pages: string[] }>("/api/kb/discover", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ url: website }),
    });
    if (!ok || !Array.isArray(data.pages)) {
      setError(data.error ?? "Site inaccessible. Vérifie l'adresse et réessaie.");
      return null;
    }
    return data;
  }

  async function findPages() {
    if (!website.trim() || finding) return;
    setFinding(true);
    setError(null);
    try {
      const found = await discover();
      if (!found) return;
      setSite(found.site);
      setPages(found.pages);
      // Par défaut : les 15 pages principales (adresses les plus courtes).
      setPicked(new Set(found.pages.slice(0, DEFAULT_SITE_PAGES)));
    } catch {
      setError("Site inaccessible. Vérifie l'adresse et réessaie.");
    } finally {
      setFinding(false);
    }
  }

  async function addDocuments(files: FileList | null) {
    if (!files?.length) return;
    const read = await Promise.all([...files].map(async (f) => ({ name: f.name, text: await f.text().catch(() => "") })));
    const usable = read.filter((d) => d.text.trim());
    setDocs((d) => [...d, ...usable].slice(0, MAX_DOCS));
    if (usable.length < read.length) setError("Certains fichiers sont vides ou illisibles : ils n'ont pas été ajoutés.");
  }

  /** Nom proposé : « Assistant <site> » si un site est utilisé, sinon « Mon assistant ». Modifiable plus tard. */
  function nameFor(siteName: string | null): string {
    if (siteName) return `Assistant ${siteName}`;
    if (activeMode === "existing") {
      const sites = new Set(groups.filter((g) => g.source.kind === "site" && g.pages.some((p) => chosenIds.has(p.id))).map((g) => g.source.name));
      if (sites.size === 1) return `Assistant ${[...sites][0]}`;
    }
    return "Mon assistant";
  }

  async function submit() {
    if (busy || missing) return;
    setBusy(true);
    setError(null);
    try {
      let chosen: string[] = [];
      let siteName = site;
      if (activeMode === "new" && useSite) {
        chosen = [...picked];
        // Adresse saisie sans « Trouver des pages » : on cherche maintenant et on garde les 15 principales.
        if (pages === null) {
          const found = await discover();
          if (!found) return;
          siteName = found.site;
          chosen = found.pages.slice(0, DEFAULT_SITE_PAGES);
        }
      }
      const existing = activeMode === "existing";
      const body = {
        ...(agentId !== null ? { agentId } : { name: nameFor(existing ? null : siteName), paused: true, onboarding: true }),
        role: roleFor(state.answers.mission),
        language,
        brief: briefFor(state.answers),
        mode: existing || useSite ? "site" : "scratch",
        website: !existing && useSite ? website.trim() : "",
        pages: chosen,
        documents: existing ? [] : docs,
        copyPages: existing ? [...chosenIds] : [],
      };
      const { ok, data } = await fetchJson<{ agent?: AgentInfo }>("/api/agents", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify(body),
      });
      if (!ok || !data.agent) throw new Error(data.error ?? "L'agent n'a pas pu être créé. Réessaie dans un instant.");
      const a = data.agent;
      setAgent({ id: a.id, name: a.name, language: a.language, preparing: a.preparing });
      setAgentLost(false);
      setAgentId(a.id);
      setPagesFound(chosen.length || undefined);
      // Formulaire remis à zéro : un prochain passage ne fait qu'ajouter des sources.
      setWebsite("");
      setSite(null);
      setPages(null);
      setPicked(new Set());
      setDocs([]);
      setSelected(null);
      setQuery("");
      setMode(null);
      setAdding(false);
      await loadKb();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "L'agent n'a pas pu être créé. Réessaie dans un instant.");
    } finally {
      setBusy(false);
    }
  }

  async function changeLanguage(code: string) {
    setLanguage(code);
    if (!agent) return;
    const { ok } = await fetchJson(`/api/agents/${agent.id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ language: code }) }).catch(
      () => ({ ok: false }),
    );
    if (!ok) setError("La langue n'a pas pu être enregistrée. Réessaie dans un instant.");
  }

  const onPrepared = useCallback(() => {
    setAgent((a) => (a ? { ...a, preparing: false } : a));
    setPagesFound(undefined);
    void loadKb();
  }, [loadKb]);

  // ---------- Affichage ----------
  const created = agentId !== null && agent !== null;
  const showForm = agentId === null || adding;

  const languageField = (
    <Section title="Langue principale" hint="Celle de ses instructions. Ton agent répond automatiquement dans la langue de chaque contact.">
      <select value={language} onChange={(e) => void changeLanguage(e.target.value)} aria-label="Langue principale" className={`${inputClass} sm:max-w-xs`}>
        {LANGUAGES.map(([code, label]) => (
          <option key={code} value={code}>
            {label}
          </option>
        ))}
      </select>
    </Section>
  );

  return (
    <>
      <StepTitle
        title="Ton site web et ta langue"
        subtitle={
          created
            ? "Ton agent est créé, en pause : il ne répond à personne avant le lancement. Tu peux encore lui ajouter des sources."
            : "Ton agent apprend à partir de ces sources. Il est créé en pause : il ne répondra à personne avant le lancement."
        }
      />

      {agentLost && (
        <p className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          L&apos;agent créé plus tôt est introuvable. Choisis tes sources pour en créer un nouveau.
        </p>
      )}

      {loadError && <p className="mb-6 text-sm text-red-600">{loadError}</p>}
      {agentError && <p className="mb-6 text-sm text-red-600">Ton agent n&apos;a pas pu être chargé. Recharge la page pour réessayer.</p>}

      {agentId !== null && !agent && !agentLost && !agentError && <p className="text-sm text-zinc-500">Chargement de ton agent…</p>}

      {created && (
        <div className="rounded-lg border border-zinc-200 bg-white">
          <div className="flex items-start gap-3.5 p-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
              <Icon name="check" size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-medium text-zinc-900">Agent créé</p>
              <p className="mt-0.5 text-sm text-zinc-500">
                « {agent.name} », en pause. {kb ? `${ownPageCount} page${ownPageCount > 1 ? "s" : ""} ou document${ownPageCount > 1 ? "s" : ""} dans ses sources.` : ""} Tu pourras
                le renommer plus tard.
              </p>
            </div>
            <span className="flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-100 px-2 py-1 text-xs font-medium text-zinc-600">
              <Icon name="pause" size={13} />
              En pause
            </span>
          </div>
          {agent.preparing && (
            <div className="border-t border-zinc-200 px-4 py-4">
              <BuildProgress agentId={agent.id} pagesFound={pagesFound} onDone={onPrepared} doneHint="Tu peux continuer." />
              <p className="mt-2 text-center text-xs text-zinc-500">Pas besoin d&apos;attendre : la préparation continue pendant les étapes suivantes.</p>
            </div>
          )}
        </div>
      )}

      {created && !adding && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setAdding(true)} className={secondaryButton}>
            <Icon name="plus" size={16} />
            Ajouter un site ou des documents
          </button>
        </div>
      )}

      {showForm && (agentId === null || agent) && (
        <div className={created ? "mt-8" : ""}>
          {hasLibrary && (
            <Section title={created ? "Ajouter des sources" : "D'où ton agent doit-il apprendre ?"}>
              <div className="grid gap-3 sm:grid-cols-2">
                <ChoiceCard
                  icon="book"
                  title="Utiliser ma base de connaissances existante"
                  text="Les pages prêtes sont copiées pour ton agent, sans être relues. Les originales ne bougent pas."
                  active={activeMode === "existing"}
                  onClick={() => setMode("existing")}
                />
                <ChoiceCard
                  icon="globe"
                  title="Ajouter un nouveau site web ou des fichiers"
                  text="Nous lisons tes pages et tes documents pour configurer ton agent."
                  active={activeMode === "new"}
                  onClick={() => setMode("new")}
                />
              </div>
            </Section>
          )}

          {activeMode === "existing" ? (
            <LibraryPicker
              groups={groups}
              chosen={chosenIds}
              query={query}
              onQuery={setQuery}
              onChange={(s) => setSelected(s)}
            />
          ) : (
            <SiteAndDocs
              website={website}
              onWebsite={(v) => {
                setWebsite(v);
                setPages(null);
                setSite(null);
              }}
              pages={pages}
              picked={picked}
              onPicked={setPicked}
              finding={finding}
              onFind={() => void findPages()}
              docs={docs}
              onAddDocs={(f) => void addDocuments(f)}
              onRemoveDoc={(i) => setDocs((d) => d.filter((_, j) => j !== i))}
            />
          )}

          {!created && languageField}

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void submit()} disabled={Boolean(missing) || busy} className={primaryButton}>
              {!busy && <Icon name={created ? "plus" : "sparkles"} size={16} />}
              {busy
                ? activeMode === "new" && useSite && pages === null
                  ? "Recherche des pages…"
                  : created
                    ? "Ajout…"
                    : "Création…"
                : created
                  ? "Ajouter à mon agent"
                  : "Créer mon agent"}
            </button>
            {created && (
              <button
                type="button"
                onClick={() => {
                  setAdding(false);
                  setError(null);
                }}
                disabled={busy}
                className="rounded-md px-3 py-2 text-sm text-zinc-500 hover:text-zinc-900 disabled:opacity-50"
              >
                Annuler
              </button>
            )}
            <p aria-live="polite" className={`min-w-0 flex-1 text-sm ${error ? "text-red-600" : "text-zinc-500"}`}>
              {error ?? missing}
            </p>
          </div>
        </div>
      )}

      {created && (
        <>
          {languageField}
          {!adding && error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        </>
      )}
    </>
  );
}

// ---------- Base existante ----------

function LibraryPicker({
  groups,
  chosen,
  query,
  onQuery,
  onChange,
}: {
  groups: Group[];
  chosen: Set<number>;
  query: string;
  onQuery: (q: string) => void;
  onChange: (s: Set<number>) => void;
}) {
  const q = query.trim().toLowerCase();
  const visible = q
    ? groups
        .map((g) => {
          const all = `${g.source.name} ${g.owner}`.toLowerCase().includes(q);
          return { ...g, pages: all ? g.pages : g.pages.filter((p) => `${p.title ?? ""} ${p.url}`.toLowerCase().includes(q)) };
        })
        .filter((g) => g.pages.length > 0)
    : groups;
  const visibleIds = visible.flatMap((g) => g.pages.map((p) => p.id));
  const total = groups.reduce((n, g) => n + g.pages.length, 0);

  const update = (ids: number[], on: boolean) => {
    const n = new Set(chosen);
    for (const id of ids) {
      if (on) n.add(id);
      else n.delete(id);
    }
    onChange(n);
  };
  // Entrée dans la recherche ne passe pas à l'étape suivante.
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter") e.preventDefault();
  };

  return (
    <Section title="Pages à réutiliser" hint="Toutes les pages prêtes sont cochées. Décoche celles qui ne concernent pas cet agent.">
      <div className="rounded-lg border border-zinc-200 bg-white">
        <div className="flex flex-wrap items-center gap-3 border-b border-zinc-200 p-3">
          <div className="relative min-w-48 flex-1">
            <Icon name="search" size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              onKeyDown={onKey}
              placeholder="Rechercher une page ou une source"
              aria-label="Rechercher une page ou une source"
              className={`${inputClass} pl-9`}
            />
          </div>
          <div className="flex items-center gap-3 text-sm">
            <button type="button" onClick={() => update(visibleIds, true)} className="text-blue-600 hover:underline">
              Tout sélectionner
            </button>
            <button type="button" onClick={() => update(visibleIds, false)} className="text-zinc-500 hover:underline">
              Aucun
            </button>
          </div>
        </div>
        <p className="border-b border-zinc-200 px-4 py-2 text-sm text-zinc-500">
          <span className="font-medium text-zinc-900 tabular-nums">{chosen.size}</span> page{chosen.size > 1 ? "s" : ""} sur {total}
        </p>
        <div className="max-h-80 overflow-y-auto">
          {visible.length === 0 && <p className="px-4 py-6 text-center text-sm text-zinc-500">Aucune page ne correspond à ta recherche.</p>}
          {visible.map((g) => {
            const ids = g.pages.map((p) => p.id);
            const all = ids.every((id) => chosen.has(id));
            return (
              <div key={g.source.id} className="border-b border-zinc-100 last:border-b-0">
                <label className="sticky top-0 flex cursor-pointer items-center gap-3 bg-zinc-50 px-4 py-2">
                  <input type="checkbox" className="accent-blue-600" checked={all} onChange={() => update(ids, !all)} aria-label={`Toute la source ${g.source.name}`} />
                  <Icon name={g.source.kind === "site" ? "globe" : "file"} size={16} className="shrink-0 text-zinc-500" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-900">{g.source.name}</span>
                  <span className="shrink-0 text-xs text-zinc-500">{g.owner}</span>
                </label>
                <ul className="py-1">
                  {g.pages.map((p) => (
                    <li key={p.id}>
                      <label className="flex cursor-pointer items-center gap-3 py-1.5 pr-4 pl-11 text-sm hover:bg-zinc-50">
                        <input type="checkbox" className="accent-blue-600" checked={chosen.has(p.id)} onChange={() => update([p.id], !chosen.has(p.id))} />
                        <span className="min-w-0 flex-1 truncate text-zinc-700">{p.title || shortUrl(p.url)}</span>
                        {p.title && g.source.kind === "site" && <span className="hidden max-w-[45%] truncate text-xs text-zinc-400 sm:block">{shortUrl(p.url)}</span>}
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </Section>
  );
}

// ---------- Nouveau site et documents ----------

function SiteAndDocs({
  website,
  onWebsite,
  pages,
  picked,
  onPicked,
  finding,
  onFind,
  docs,
  onAddDocs,
  onRemoveDoc,
}: {
  website: string;
  onWebsite: (v: string) => void;
  pages: string[] | null;
  picked: Set<string>;
  onPicked: (s: Set<string>) => void;
  finding: boolean;
  onFind: () => void;
  docs: Doc[];
  onAddDocs: (f: FileList | null) => void;
  onRemoveDoc: (i: number) => void;
}) {
  // Entrée dans l'adresse lance la recherche des pages, pas l'étape suivante.
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    onFind();
  };
  const toggle = (p: string) => {
    const n = new Set(picked);
    if (n.has(p)) n.delete(p);
    else n.add(p);
    onPicked(n);
  };

  return (
    <>
      <Section title="Ton site web" hint="Nous lisons ces pages pour configurer ton agent. Tu peux aussi n'ajouter que des documents.">
        <div className="flex gap-2">
          <input
            value={website}
            onChange={(e) => onWebsite(e.target.value)}
            onKeyDown={onKey}
            inputMode="url"
            placeholder="monsite.com"
            aria-label="Adresse du site web"
            className={inputClass}
          />
          <button type="button" onClick={onFind} disabled={!website.trim() || finding} className={secondaryButton}>
            <Icon name="search" size={16} />
            {finding ? "Recherche…" : "Trouver des pages"}
          </button>
        </div>
        <p className="mt-1.5 text-xs text-zinc-500">L&apos;adresse suffit, inutile d&apos;ajouter https://</p>

        {pages && (
          <div className="mt-4 rounded-lg border border-zinc-200 bg-white">
            <div className="flex items-center justify-between gap-3 border-b border-zinc-200 px-4 py-2 text-sm">
              <span className="text-zinc-500">
                <span className="font-medium text-zinc-900 tabular-nums">{picked.size}</span> page{picked.size > 1 ? "s" : ""} sur {pages.length} ({MAX_SITE_PAGES}{" "}
                max)
              </span>
              <span className="flex items-center gap-3">
                <button type="button" className="text-blue-600 hover:underline" onClick={() => onPicked(new Set(pages.slice(0, MAX_SITE_PAGES)))}>
                  Tout ({MAX_SITE_PAGES} max)
                </button>
                <button type="button" className="text-zinc-500 hover:underline" onClick={() => onPicked(new Set())}>
                  Aucune
                </button>
              </span>
            </div>
            {pages.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-zinc-500">Aucune page trouvée sur ce site.</p>
            ) : (
              <ul className="max-h-64 overflow-y-auto py-1">
                {pages.map((p) => (
                  <li key={p}>
                    <label className="flex cursor-pointer items-center gap-3 px-4 py-1.5 text-sm hover:bg-zinc-50">
                      <input
                        type="checkbox"
                        className="accent-blue-600"
                        checked={picked.has(p)}
                        disabled={!picked.has(p) && picked.size >= MAX_SITE_PAGES}
                        onChange={() => toggle(p)}
                      />
                      <span className="truncate font-mono text-xs text-zinc-700">{shortUrl(p)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Section>

      <Section title="Documents (facultatif)" hint="Listes de prix, brochures, FAQ : fichiers .txt, .md ou .csv, 10 au maximum.">
        <label
          className={`${secondaryButton} cursor-pointer focus-within:border-blue-600 ${docs.length >= MAX_DOCS ? "pointer-events-none border-zinc-200 text-zinc-400" : ""}`}
        >
          <Icon name="plus" size={16} />
          Ajouter un document
          <input
            type="file"
            multiple
            accept=".txt,.md,.csv,text/plain,text/markdown,text/csv"
            className="sr-only"
            disabled={docs.length >= MAX_DOCS}
            onChange={(e) => {
              onAddDocs(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        {docs.length > 0 && (
          <ul className="mt-3 divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
            {docs.map((d, i) => (
              <li key={`${d.name}-${i}`} className="flex items-center gap-3 px-4 py-2 text-sm">
                <Icon name="file" size={16} className="shrink-0 text-zinc-400" />
                <span className="min-w-0 flex-1 truncate text-zinc-900">{d.name}</span>
                <button
                  type="button"
                  onClick={() => onRemoveDoc(i)}
                  aria-label={`Retirer ${d.name}`}
                  className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-red-600"
                >
                  <Icon name="x" size={15} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

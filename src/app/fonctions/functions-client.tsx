"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "../icons";

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type ParamType = "string" | "number" | "boolean" | "array" | "query_param";
type Param = { name: string; type: ParamType; required: boolean; description: string; bodyPath: string };
type Def = {
  name: string;
  description: string;
  aiAction: string;
  method: Method;
  url: string;
  headers: { key: string; value: string }[];
  params: Param[];
  skipSystemData: boolean;
  mapping: { from: string; to: string }[];
  readOnly: boolean;
  cache: boolean;
  maxPerConversation: number | null;
  maxPerPeriod: number | null;
  periodMinutes: number | null;
  async: boolean;
};
type Fn = Def & { id: number; createdAt: number; agentIds: number[]; calls: number; failing: { count: number; lastError: string; lastAt: number } | null };
type Data = { functions: Fn[]; agents: { id: number; name: string }[]; signing: { enabled: boolean; secret: string } };
type TestResult = { ok: boolean; status: number | null; ms: number; error: string | null; body: unknown; forAi: unknown; request: { method: Method; url: string; body: string | null }; job?: string };
type Late = { status: "creating" | "pending" | "done" | "failed" | "expired"; result: unknown; error: string | null };

const METHOD_STYLE: Record<Method, string> = {
  GET: "bg-blue-50 text-blue-700",
  POST: "bg-green-50 text-green-700",
  PUT: "bg-orange-50 text-orange-700",
  PATCH: "bg-amber-50 text-amber-700",
  DELETE: "bg-red-50 text-red-700",
};
const TYPE_LABEL: Record<ParamType, string> = { string: "string", number: "number", boolean: "boolean", array: "array", query_param: "query_param" };
const EMPTY: Def = {
  name: "",
  description: "",
  aiAction: "",
  method: "GET",
  url: "",
  headers: [],
  params: [],
  skipSystemData: false,
  mapping: [],
  readOnly: false,
  cache: false,
  maxPerConversation: null,
  maxPerPeriod: null,
  periodMinutes: null,
  async: false,
};
const input = "w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-zinc-400";
const mono = "font-mono text-[13px]";
const SECRET_HEADER = /auth|key|token|secret|password|signature/i;
const fmtDate = (ts: number) => new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

export function FunctionsClient() {
  const [data, setData] = useState<Data | null>(null);
  const [editing, setEditing] = useState<Fn | "new" | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/fonctions", { cache: "no-store" });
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

  async function remove(f: Fn) {
    const used = f.agentIds.length ? ` ${f.agentIds.length > 1 ? `Les ${f.agentIds.length} agents qui l'utilisent` : "L'agent qui l'utilise"} ne pourront plus l'appeler.` : "";
    if (!window.confirm(`Supprimer la fonction « ${f.name} » ?${used}`)) return;
    const r = await fetch(`/api/fonctions/${f.id}`, { method: "DELETE" });
    if (r.ok) {
      setToast("Fonction supprimée.");
      void load();
    }
  }

  return (
    <main className="min-h-full px-8 py-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Fonctions personnalisées</h1>
          <p className="mt-1 max-w-2xl text-zinc-500">
            Appels vers vos autres applications que l&apos;IA peut effectuer pendant une discussion : prendre des rendez-vous, mettre à jour votre CRM, effectuer des
            recherches.
          </p>
        </div>
        <button onClick={() => setEditing("new")} className="flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
          <Icon name="plus" size={16} /> Nouvelle fonction
        </button>
      </div>

      {!data ? (
        <p className="mt-10 text-sm text-zinc-400">Chargement…</p>
      ) : data.functions.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-2xl border border-zinc-200 bg-white px-6 py-14 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <Icon name="code" size={30} />
          </span>
          <p className="mt-4 text-lg font-semibold">Aucune fonction personnalisée pour le moment</p>
          <p className="mt-1 max-w-lg text-sm text-zinc-500">
            Les fonctions personnalisées permettent à l&apos;IA d&apos;interagir avec vos autres applications. Créez votre première fonction pour permettre au bot de
            prendre des rendez-vous, effectuer des recherches ou mettre à jour votre CRM.
          </p>
        </div>
      ) : (
        <div className="mt-6 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50/60 text-left text-xs font-semibold tracking-wide text-zinc-500 uppercase">
              <tr>
                <th className="px-5 py-3">Nom</th>
                <th className="px-5 py-3">Description</th>
                <th className="px-5 py-3">Méthode</th>
                <th className="px-5 py-3">Agents</th>
                <th className="px-5 py-3">Créée</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {data.functions.map((f) => (
                <tr key={f.id} className="align-top hover:bg-zinc-50/50">
                  <td className="px-5 py-3.5">
                    <button onClick={() => setEditing(f)} className={`${mono} font-semibold text-zinc-900 hover:text-blue-700`}>
                      {f.name}
                    </button>
                    {f.failing && (
                      <p className="mt-1 max-w-xs text-xs text-red-600" title={f.failing.lastError}>
                        En échec · {f.failing.count} erreur{f.failing.count > 1 ? "s" : ""} · {f.failing.lastError.slice(0, 60)}
                      </p>
                    )}
                    <p className="mt-0.5 text-xs text-zinc-400">
                      {f.calls} appel{f.calls > 1 ? "s" : ""}
                    </p>
                  </td>
                  <td className="max-w-sm px-5 py-3.5 text-zinc-600" title={f.description}>
                    {f.description.length > 50 ? `${f.description.slice(0, 50)}…` : f.description || "—"}
                  </td>
                  <td className="px-5 py-3.5">
                    <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${METHOD_STYLE[f.method]}`}>{f.method}</span>
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex flex-wrap gap-1">
                      {f.agentIds.length ? (
                        f.agentIds.map((id) => (
                          <Link key={id} href={`/agents/${id}?tab=capabilities`} className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700 hover:bg-zinc-200">
                            {agentName.get(id) ?? `Agent ${id}`}
                          </Link>
                        ))
                      ) : (
                        <span className="text-xs text-amber-700">Aucun agent</span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 whitespace-nowrap text-zinc-500">{fmtDate(f.createdAt)}</td>
                  <td className="px-5 py-3.5">
                    <div className="flex justify-end gap-1">
                      <button onClick={() => setEditing(f)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label="Modifier">
                        <Icon name="pen" size={15} />
                      </button>
                      <button onClick={() => remove(f)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600" aria-label="Supprimer">
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-zinc-200 px-5 py-3 text-xs text-zinc-500">
            Pour qu&apos;un agent puisse appeler une fonction, active-la dans <b>Agents IA → l&apos;agent → Capacités de l&apos;IA</b>, puis enregistre.
          </p>
        </div>
      )}

      {data && <SigningCard signing={data.signing} onChange={(s) => setData({ ...data, signing: s })} notify={setToast} />}

      {editing && (
        <FunctionModal
          fn={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null);
            setToast(msg);
            void load();
          }}
        />
      )}
      {toast && <div className="fixed right-6 bottom-6 z-50 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm text-white shadow-lg">{toast}</div>}
    </main>
  );
}

// ---------------- Signature des requêtes ----------------

function SigningCard({ signing, onChange, notify }: { signing: Data["signing"]; onChange: (s: Data["signing"]) => void; notify: (m: string) => void }) {
  const [show, setShow] = useState(false);
  const [help, setHelp] = useState(false);

  async function save(enabled: boolean, regenerate = false) {
    if (regenerate && !window.confirm("Générer un nouveau secret ? L'ancien ne fonctionnera plus : mets à jour la vérification dans ton service.")) return;
    const r = await fetch("/api/fonctions/signature", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled, regenerate }) });
    if (r.ok) {
      onChange(await r.json());
      notify(regenerate ? "Nouveau secret créé." : enabled ? "Signature activée." : "Signature désactivée.");
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-zinc-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="flex items-center gap-2 font-semibold">
            <Icon name="key" size={16} className="text-amber-500" /> Signature des requêtes
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            Les appels de vos fonctions personnalisées incluent un en-tête de signature que votre service peut vérifier, pour être sûr que la requête vient bien de
            Stark.{" "}
            <button onClick={() => setHelp(!help)} className="font-medium text-blue-700 underline-offset-2 hover:underline">
              Comment vérifier
            </button>
          </p>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={signing.enabled} onChange={(e) => save(e.target.checked)} className="h-4 w-4 accent-blue-600" />
          Activer la signature
        </label>
      </div>
      {signing.enabled && signing.secret && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <code className={`${mono} rounded-lg bg-zinc-100 px-3 py-2`}>{show ? signing.secret : `${signing.secret.slice(0, 8)}${"•".repeat(24)}`}</code>
          <button onClick={() => setShow(!show)} className="rounded-lg px-2.5 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100">
            {show ? "Masquer" : "Afficher"}
          </button>
          <button
            onClick={() => {
              void navigator.clipboard?.writeText(signing.secret);
              notify("Secret copié.");
            }}
            className="rounded-lg px-2.5 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100"
          >
            Copier
          </button>
          <button onClick={() => save(true, true)} className="rounded-lg px-2.5 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100">
            Régénérer
          </button>
        </div>
      )}
      {help && (
        <div className="mt-4 rounded-xl bg-zinc-50 p-4 text-sm text-zinc-600">
          <p>
            Chaque requête reçoit <code className={mono}>X-Stark-Timestamp</code> (secondes) et <code className={mono}>X-Stark-Signature</code> ={" "}
            <code className={mono}>sha256=</code> + HMAC-SHA256 en hexadécimal de <code className={mono}>timestamp + &quot;.&quot; + corps brut</code>, avec ton secret.
            Refuse les requêtes dont le timestamp a plus de 5 minutes.
          </p>
          <pre className={`${mono} mt-3 overflow-x-auto rounded-lg bg-zinc-900 p-3 text-zinc-100`}>{`// Node.js
const crypto = require("crypto");
const ts = req.headers["x-stark-timestamp"];
const expected = "sha256=" + crypto.createHmac("sha256", SECRET).update(ts + "." + rawBody).digest("hex");
const ok = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(req.headers["x-stark-signature"]))
  && Math.abs(Date.now() / 1000 - Number(ts)) < 300;`}</pre>
        </div>
      )}
    </section>
  );
}

// ---------------- Création / modification ----------------

function FunctionModal({ fn, onClose, onSaved }: { fn: Fn | null; onClose: () => void; onSaved: (msg: string) => void }) {
  const [def, setDef] = useState<Def>(() => {
    if (!fn) return EMPTY;
    const { name, description, aiAction, method, url, headers, params, skipSystemData, mapping, readOnly, cache, maxPerConversation, maxPerPeriod, periodMinutes } = fn;
    return { name, description, aiAction, method, url, headers, params, skipSystemData, mapping, readOnly, cache, maxPerConversation, maxPerPeriod, periodMinutes, async: Boolean(fn.async) };
  });
  const [mode, setMode] = useState<"visual" | "json">("visual");
  const [json, setJson] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMapping, setShowMapping] = useState(def.mapping.length > 0);
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const [testArgs, setTestArgs] = useState<Record<string, string>>({});
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<TestResult | null>(null);
  const [late, setLate] = useState<Late | null>(null);

  // Test « Résultat plus tard » : on attend le résultat envoyé sur le lien de rappel (5 minutes au plus).
  useEffect(() => {
    const token = test?.job;
    if (!token) return;
    let stop = false;
    const until = Date.now() + 5 * 60_000;
    const tick = async () => {
      if (stop) return;
      const res = await fetch(`/api/fonctions/jobs/${token}`).catch(() => null);
      const body = res?.ok ? ((await res.json()) as Late) : null;
      if (stop) return;
      if (body) setLate(body);
      if (body && (body.status === "done" || body.status === "failed" || body.status === "expired")) return;
      if (Date.now() < until) setTimeout(tick, 2000);
    };
    tick();
    return () => {
      stop = true;
    };
  }, [test?.job]);

  const set = <K extends keyof Def>(k: K, v: Def[K]) => setDef((d) => ({ ...d, [k]: v }));
  const num = (v: string) => (v.trim() === "" ? null : Math.max(1, Math.round(Number(v)) || 1));

  function switchMode(m: "visual" | "json") {
    if (m === mode) return;
    if (m === "json") {
      setJson(JSON.stringify(def, null, 2));
      setJsonError(null);
      setMode("json");
    } else {
      try {
        setDef({ ...EMPTY, ...JSON.parse(json) });
        setJsonError(null);
        setMode("visual");
      } catch {
        setJsonError("JSON invalide : corrige-le avant de revenir au mode visuel.");
      }
    }
  }
  const current = (): Def | null => {
    if (mode === "visual") return def;
    try {
      return { ...EMPTY, ...JSON.parse(json) };
    } catch {
      setJsonError("JSON invalide.");
      return null;
    }
  };

  async function save() {
    const d = current();
    if (!d) return;
    setError(null);
    if (!d.name.trim()) return setError("Donne un nom à la fonction.");
    if (!d.url.trim()) return setError("Indique l'URL à appeler.");
    setBusy(true);
    const res = await fetch(fn ? `/api/fonctions/${fn.id}` : "/api/fonctions", {
      method: fn ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(d),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(body.error ?? "Échec de l'enregistrement.");
    onSaved(fn ? "Fonction modifiée." : "Fonction créée. Active-la maintenant dans les Capacités de l'IA de tes agents.");
  }

  async function runTest() {
    const d = current();
    if (!d) return;
    setTesting(true);
    setTest(null);
    setLate(null);
    setError(null);
    const res = await fetch("/api/fonctions/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ def: d, args: testArgs }) });
    const body = await res.json().catch(() => ({}));
    setTesting(false);
    if (!res.ok) return setError(body.error ?? "Test impossible.");
    setTest(body);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={onClose}>
      <div className="flex max-h-[94vh] w-full max-w-2xl flex-col rounded-lg bg-white shadow-[0_0_20px_rgba(0,0,0,0.1)]" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b border-zinc-200 px-6 py-5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Icon name="code" size={20} />
          </span>
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-medium text-zinc-800">{fn ? "Modifier la fonction" : "Nouvelle fonction personnalisée"}</h2>
              <div className="flex rounded-xl bg-zinc-100 p-0.5 text-xs font-semibold">
                {(["visual", "json"] as const).map((m) => (
                  <button key={m} onClick={() => switchMode(m)} className={`rounded-lg px-3 py-1.5 ${mode === m ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500"}`}>
                    {m === "visual" ? "Visuel" : "</> JSON"}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-sm text-zinc-500">Une API HTTP que l&apos;IA peut appeler pendant une conversation.</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100" aria-label="Fermer">
            ✕
          </button>
        </div>

        <div className="space-y-6 overflow-y-auto px-6 py-5">
          {mode === "json" ? (
            <div>
              <textarea value={json} onChange={(e) => setJson(e.target.value)} rows={26} spellCheck={false} className={`${input} ${mono}`} />
              {jsonError && <p className="mt-1 text-sm text-red-600">{jsonError}</p>}
            </div>
          ) : (
            <>
              <Section title="Détails">
                <Label required>Nom</Label>
                <input value={def.name} onChange={(e) => set("name", e.target.value.replace(/\s+/g, "_"))} placeholder="statut_commande" className={`${input} ${mono}`} />
                <Hint>Lettres, chiffres et _ (ex. statut_commande). C&apos;est le nom que l&apos;IA utilise.</Hint>
                <Label>Description</Label>
                <textarea
                  value={def.description}
                  onChange={(e) => set("description", e.target.value)}
                  rows={3}
                  placeholder="Récupère le statut actuel d'une commande par son numéro. À utiliser quand le client demande où en est sa commande ; demande d'abord le numéro."
                  className={input}
                />
                <Hint>L&apos;IA lit ce texte pour décider QUAND appeler la fonction : sois précis.</Hint>
                <Label>Action de l&apos;IA</Label>
                <textarea
                  value={def.aiAction}
                  onChange={(e) => set("aiAction", e.target.value)}
                  rows={2}
                  placeholder="Indique au client le statut actuel de la commande et la date de livraison estimée."
                  className={input}
                />
                <Hint>Que doit faire l&apos;IA avec le résultat ?</Hint>
              </Section>

              <Section title="Requête">
                <div className="flex gap-3">
                  <div className="w-32 shrink-0">
                    <Label>Méthode</Label>
                    <select value={def.method} onChange={(e) => set("method", e.target.value as Method)} className={input}>
                      {(["GET", "POST", "PUT", "PATCH", "DELETE"] as Method[]).map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex-1">
                    <Label required>URL</Label>
                    <input value={def.url} onChange={(e) => set("url", e.target.value.trim())} placeholder="https://api.example.com/endpoint" className={`${input} ${mono}`} />
                  </div>
                </div>
                {def.method === "GET" && <Hint>En GET, les paramètres partent dans l&apos;URL (?nom=valeur) et les données système ne sont pas envoyées.</Hint>}
                <ToggleLine
                  title="Ignorer les données système"
                  text="Ne pas envoyer les données système du contact et de l'agent dans le corps de la requête (champ « system »)."
                  checked={def.skipSystemData}
                  onChange={(v) => set("skipSystemData", v)}
                />
                <ToggleLine
                  title="Résultat plus tard (tâche longue)"
                  text="Pour un service qui a besoin de plus de 30 secondes (n8n, Make, Zapier…). Il répond tout de suite, puis envoie le résultat sur le lien de rappel reçu ; l'IA prévient le client et lui écrit dès que le résultat arrive."
                  checked={def.async}
                  onChange={(v) => set("async", v)}
                />
                {def.async && (
                  <Hint>
                    La requête contient <code className={mono}>callback_url</code> (dans le corps, ou dans l&apos;URL en GET). Envoie le résultat en POST (JSON) sur
                    ce lien, une seule fois, dans les 24 h. Dans n8n : réponds tout de suite avec « Respond to Webhook », fais le traitement, puis termine par un
                    nœud « HTTP Request » en POST vers <code className={mono}>{"{{ $('Webhook').item.json.body.callback_url }}"}</code>.
                  </Hint>
                )}
              </Section>

              <Section title="En-têtes">
                {def.headers.length === 0 && <p className="text-sm text-zinc-400">Aucun en-tête.</p>}
                {def.headers.map((h, i) => {
                  const secret = SECRET_HEADER.test(h.key) && !revealed.has(i);
                  return (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        value={h.key}
                        onChange={(e) => set("headers", def.headers.map((x, j) => (j === i ? { ...x, key: e.target.value.trim() } : x)))}
                        placeholder="Authorization"
                        className={`${input} ${mono}`}
                      />
                      <div className="relative w-full">
                        <input
                          type={secret ? "password" : "text"}
                          value={h.value}
                          onChange={(e) => set("headers", def.headers.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
                          placeholder="Bearer …"
                          autoComplete="off"
                          className={`${input} ${mono} pr-16`}
                        />
                        {SECRET_HEADER.test(h.key) && (
                          <button
                            type="button"
                            onClick={() => setRevealed((r) => new Set(r.has(i) ? [...r].filter((x) => x !== i) : [...r, i]))}
                            className="absolute top-1/2 right-2 -translate-y-1/2 rounded px-1.5 text-xs text-zinc-500 hover:bg-zinc-100"
                          >
                            {secret ? "Voir" : "Cacher"}
                          </button>
                        )}
                      </div>
                      <button onClick={() => set("headers", def.headers.filter((_, j) => j !== i))} className="rounded-lg p-2 text-red-500 hover:bg-red-50" aria-label="Retirer l'en-tête">
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                  );
                })}
                <AddButton onClick={() => set("headers", [...def.headers, { key: "", value: "" }])}>Ajouter un en-tête</AddButton>
                <Hint>Les valeurs sont chiffrées dans la base. Utilise une clé d&apos;accès dédiée aux droits limités.</Hint>
              </Section>

              <Section title="Paramètres d'entrée">
                {def.params.length === 0 && <p className="text-sm text-zinc-400">Aucun paramètre d&apos;entrée.</p>}
                {def.params.map((p, i) => {
                  const upd = (patch: Partial<Param>) => set("params", def.params.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                  return (
                    <div key={i} className="space-y-2 rounded-xl border border-zinc-200 p-4">
                      <div className="flex items-end gap-2">
                        <div className="flex-1">
                          <Label>Nom</Label>
                          <input value={p.name} onChange={(e) => upd({ name: e.target.value.replace(/\s+/g, "_") })} placeholder="order_id" className={`${input} ${mono}`} />
                        </div>
                        <div className="w-40">
                          <Label>Type</Label>
                          <select value={p.type} onChange={(e) => upd({ type: e.target.value as ParamType })} className={input}>
                            {(Object.keys(TYPE_LABEL) as ParamType[]).map((t) => (
                              <option key={t} value={t}>
                                {TYPE_LABEL[t]}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button onClick={() => set("params", def.params.filter((_, j) => j !== i))} className="rounded-lg p-2.5 text-red-500 hover:bg-red-50" aria-label="Retirer le paramètre">
                          <Icon name="trash" size={15} />
                        </button>
                      </div>
                      <label className="flex items-center justify-between text-xs font-semibold tracking-wide text-zinc-500 uppercase">
                        Requis
                        <input type="checkbox" checked={p.required} onChange={(e) => upd({ required: e.target.checked })} className="h-4 w-4 accent-blue-600" />
                      </label>
                      <Label>Description</Label>
                      <input value={p.description} onChange={(e) => upd({ description: e.target.value })} placeholder="L'identifiant de la commande à rechercher." className={input} />
                      {p.type !== "query_param" && def.method !== "GET" && (
                        <>
                          <Label>Chemin dans le corps de la requête</Label>
                          <input value={p.bodyPath} onChange={(e) => upd({ bodyPath: e.target.value.trim() })} placeholder="data.items" className={`${input} ${mono}`} />
                          <Hint>Optionnel : « order.id » envoie la valeur sous la forme {"{ \"order\": { \"id\": … } }"}. Vide = champ de premier niveau.</Hint>
                        </>
                      )}
                    </div>
                  );
                })}
                <AddButton onClick={() => set("params", [...def.params, { name: "", type: "string", required: false, description: "", bodyPath: "" }])}>Ajouter un paramètre</AddButton>
              </Section>

              <Section title="Mappage de réponse">
                <button onClick={() => setShowMapping(!showMapping)} className="flex items-center gap-1 text-sm font-medium text-zinc-600 hover:text-zinc-900">
                  {showMapping ? "▾" : "▸"} Avancé
                </button>
                <Hint>
                  Choisis des champs précis (de premier niveau) de la réponse de l&apos;API à transmettre à l&apos;IA, au lieu de toute la réponse. Vide = toute la
                  réponse.
                </Hint>
                {showMapping && (
                  <>
                    {def.mapping.map((m, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <input
                          value={m.from}
                          onChange={(e) => set("mapping", def.mapping.map((x, j) => (j === i ? { ...x, from: e.target.value.trim() } : x)))}
                          placeholder="Champ de la réponse (ex. status)"
                          className={`${input} ${mono}`}
                        />
                        <span className="text-zinc-400">→</span>
                        <input
                          value={m.to}
                          onChange={(e) => set("mapping", def.mapping.map((x, j) => (j === i ? { ...x, to: e.target.value.trim() } : x)))}
                          placeholder="Nom pour l'IA (ex. statut)"
                          className={`${input} ${mono}`}
                        />
                        <button onClick={() => set("mapping", def.mapping.filter((_, j) => j !== i))} className="rounded-lg p-2 text-red-500 hover:bg-red-50" aria-label="Retirer">
                          <Icon name="trash" size={15} />
                        </button>
                      </div>
                    ))}
                    <AddButton onClick={() => set("mapping", [...def.mapping, { from: "", to: "" }])}>Ajouter un champ</AddButton>
                  </>
                )}
              </Section>

              <Section title="Limites d'exécution">
                <Hint>Optionnel. Définissez la fréquence à laquelle l&apos;IA peut exécuter cette fonction et si un résultat précédent peut être réutilisé.</Hint>
                <ToggleLine
                  title="Fonction en lecture seule"
                  text="Cette fonction lit uniquement des données et peut être exécutée à nouveau sans risque. Ne l'activez que si elle ne crée ou ne modifie jamais rien."
                  checked={def.readOnly}
                  onChange={(v) => set("readOnly", v)}
                />
                <ToggleLine
                  title="Utiliser le résultat mis en cache pour les appels répétés"
                  text="Si l'IA rappelle cette fonction avec les mêmes valeurs dans la même discussion, le résultat précédent est réutilisé au lieu de rappeler votre service."
                  checked={def.cache}
                  onChange={(v) => set("cache", v)}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label>Nombre max. d&apos;exécutions par conversation</Label>
                    <input type="number" min={1} value={def.maxPerConversation ?? ""} onChange={(e) => set("maxPerConversation", num(e.target.value))} placeholder="Aucune limite" className={input} />
                    <Hint>Laisser vide pour aucune limite.</Hint>
                  </div>
                  <div>
                    <Label>Nombre max. d&apos;exécutions par période</Label>
                    <div className="flex items-center gap-2">
                      <input type="number" min={1} value={def.maxPerPeriod ?? ""} onChange={(e) => set("maxPerPeriod", num(e.target.value))} placeholder="Exécutions" className={input} />
                      <span className="shrink-0 text-xs text-zinc-500">en</span>
                      <input type="number" min={1} value={def.periodMinutes ?? ""} onChange={(e) => set("periodMinutes", num(e.target.value))} placeholder="Minutes" className={input} />
                      <span className="shrink-0 text-xs text-zinc-500">min</span>
                    </div>
                    <Hint>Laisser les deux champs vides pour aucune limite.</Hint>
                  </div>
                </div>
              </Section>
            </>
          )}

          <Section title="Test">
            {(mode === "visual" ? def.params : []).filter((p) => p.name).length === 0 ? (
              <p className="text-sm text-zinc-500">{mode === "visual" ? "Aucun paramètre d'entrée à remplir. Exécutez la requête telle quelle." : "Les paramètres du JSON seront envoyés vides."}</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {def.params
                  .filter((p) => p.name)
                  .map((p) => (
                    <div key={p.name}>
                      <Label required={p.required}>
                        {p.name} <span className="font-normal normal-case">({p.type})</span>
                      </Label>
                      <input
                        value={testArgs[p.name] ?? ""}
                        onChange={(e) => setTestArgs({ ...testArgs, [p.name]: e.target.value })}
                        placeholder={p.type === "array" ? "8624, 8625" : p.type === "boolean" ? "true / false" : p.description || "valeur"}
                        className={input}
                      />
                    </div>
                  ))}
              </div>
            )}
            <button onClick={runTest} disabled={testing} className="flex items-center gap-1.5 rounded-xl border border-zinc-200 px-4 py-2 text-sm font-semibold hover:bg-zinc-50 disabled:opacity-60">
              <Icon name="play" size={14} /> {testing ? "Exécution…" : "Exécuter le test"}
            </button>
            {test && (
              <div className={`rounded-xl border p-3 ${test.ok ? "border-green-200 bg-green-50/50" : "border-red-200 bg-red-50/50"}`}>
                <p className={`text-sm font-semibold ${test.ok ? "text-green-700" : "text-red-700"}`}>
                  {test.ok ? "✓ Réussi" : "✕ Échec"}
                  {test.status !== null && ` · HTTP ${test.status}`} · {test.ms} ms
                </p>
                {test.error && <p className="mt-1 text-sm text-red-700">{test.error}</p>}
                <p className={`${mono} mt-2 break-all text-zinc-500`}>
                  {test.request.method} {test.request.url}
                </p>
                {test.body !== null && test.body !== undefined && (
                  <>
                    <p className="mt-2 text-xs font-semibold text-zinc-500 uppercase">Réponse brute</p>
                    <pre className={`${mono} mt-1 max-h-60 overflow-auto rounded-lg bg-zinc-900 p-3 text-zinc-100`}>
                      {typeof test.body === "string" ? test.body : JSON.stringify(test.body, null, 2)}
                    </pre>
                  </>
                )}
                {test.ok && test.job && (
                  <div className="mt-3 rounded-lg border border-zinc-200 bg-white p-3">
                    {!late || late.status === "creating" || late.status === "pending" ? (
                      <p className="text-sm text-zinc-600">⏳ En attente du résultat sur le lien de rappel… (la page vérifie toutes les 2 secondes)</p>
                    ) : late.status === "done" ? (
                      <>
                        <p className="text-sm font-semibold text-green-700">✓ Résultat reçu sur le lien de rappel</p>
                        <p className="mt-1 text-xs text-zinc-500">Ce que l&apos;IA recevra (après mappage) pour écrire au client :</p>
                        <pre className={`${mono} mt-1 max-h-40 overflow-auto rounded-lg bg-zinc-100 p-3`}>
                          {typeof late.result === "string" ? late.result : JSON.stringify(late.result, null, 2)}
                        </pre>
                      </>
                    ) : (
                      <p className="text-sm text-red-700">{late.status === "expired" ? "Le lien de rappel a expiré (24 h)." : late.error ?? "La demande a échoué."}</p>
                    )}
                  </div>
                )}
                {test.ok && !test.job && def.mapping.length > 0 && (
                  <>
                    <p className="mt-2 text-xs font-semibold text-zinc-500 uppercase">Ce que l&apos;IA reçoit (après mappage)</p>
                    <pre className={`${mono} mt-1 max-h-40 overflow-auto rounded-lg bg-zinc-100 p-3`}>{JSON.stringify(test.forAi, null, 2)}</pre>
                  </>
                )}
              </div>
            )}
          </Section>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-zinc-200 px-6 py-4">
          {error && <p className="mr-auto text-sm text-red-600">{error}</p>}
          <button onClick={onClose} className="rounded-md bg-[#6f6f6f] px-4 py-2 text-sm text-white hover:bg-[#5a5d61]">
            Annuler
          </button>
          <button onClick={save} disabled={busy} className="rounded-md bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:bg-blue-300">
            {busy ? "Enregistrement…" : fn ? "Enregistrer" : "Créer la fonction"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-bold tracking-wide text-zinc-800 uppercase">{title}</h3>
      {children}
    </section>
  );
}
function Label({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <p className="pt-1 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
      {children}
      {required && <span className="text-red-500"> *</span>}
    </p>
  );
}
function Hint({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-zinc-500">{children}</p>;
}
function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="flex items-center gap-1 text-sm font-medium text-zinc-600 hover:text-zinc-900">
      <Icon name="plus" size={14} /> {children}
    </button>
  );
}
function ToggleLine({ title, text, checked, onChange }: { title: string; text: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-zinc-200 px-4 py-3">
      <span>
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-zinc-500">{text}</span>
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-blue-600" />
    </label>
  );
}

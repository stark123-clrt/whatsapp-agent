"use client";

import "@xyflow/react/dist/style.css";

import {
  addEdge,
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { graphProblems, NODES, nodeDef, type Automation, type AutomationSettings, type Graph, type NodeDef, type Run } from "@/lib/automation-types";
import { Icon, type IconName } from "../../icons";
import { RunDetail } from "../run-detail";
import { choicesFor, FieldInput, type Options, type VarItem } from "./fields";

type NodeData = { kind: string; label?: string; notes?: string; config: Record<string, unknown> };
type FlowNode = Node<NodeData, "auto">;

const ICONS: Record<string, IconName> = {
  message: "chat",
  send: "megaphone",
  userPlus: "users",
  tag: "tag",
  deal: "briefcase",
  calendar: "calendar",
  clock: "clock",
  task: "checkCircle",
  plug: "plug",
  webhook: "webhook",
  play: "play",
  sparkles: "sparkles",
  bot: "robot",
  moon: "pause",
  user: "user",
  list: "list",
  mail: "file",
  bell: "alert",
  note: "note",
  branch: "code",
  hourglass: "clock",
};
const FAMILY: Record<string, { label: string; text: string; chip: string; ring: string }> = {
  trigger: { label: "Déclencheur", text: "text-emerald-700", chip: "bg-emerald-50 text-emerald-600", ring: "border-emerald-300" },
  action: { label: "Action", text: "text-blue-700", chip: "bg-blue-50 text-blue-600", ring: "border-blue-300" },
  logic: { label: "Logique", text: "text-violet-700", chip: "bg-violet-50 text-violet-600", ring: "border-violet-300" },
};

// Contexte partagé avec les blocs du canevas (choix des listes, numéros, état du dernier test).
const Ctx = createContext<{ options: Options | null; order: Map<string, number>; status: Map<string, string> }>({ options: null, order: new Map(), status: new Map() });

/** Résumé d'une ligne affiché dans le bloc (canal, texte, délai…). */
function summary(def: NodeDef, config: Record<string, unknown>, options: Options | null): string {
  if (def.kind === "delay" || def.kind === "wait_reply" || def.kind === "appt_before") {
    const n = Number(config.amount) || (def.kind === "appt_before" ? 1 : 0);
    const unit = { minutes: "min", hours: "h", days: "jour(s)" }[String(config.unit || (def.kind === "appt_before" ? "hours" : "minutes"))];
    return n ? `${def.kind === "appt_before" ? "" : "Jusqu'à "}${n} ${unit}${def.kind === "appt_before" ? " avant" : ""}` : "Durée à régler";
  }
  if (def.kind === "condition") {
    const op = def.fields.find((f) => f.key === "op")?.options?.find((o) => o.value === (config.op || "contains"))?.label ?? "";
    return config.left ? `${String(config.left)} ${op} ${config.right ?? ""}`.trim() : "Condition à régler";
  }
  const parts: string[] = [];
  for (const f of def.fields) {
    const v = config[f.key];
    if (v === undefined || v === null || v === "" || f.type === "keyvalue" || f.type === "toggle") continue;
    if (Array.isArray(v)) continue;
    const choice = choicesFor(f, options).find((c) => c.value === String(v));
    parts.push(choice ? choice.label : String(v));
    if (parts.length === 2) break;
  }
  return parts.join(" · ") || (def.fields.some((f) => f.required) ? "À configurer" : def.description);
}

function AutoNode({ id, data, selected }: NodeProps<FlowNode>) {
  const { options, order, status } = useContext(Ctx);
  const def = nodeDef(data.kind);
  if (!def) return null;
  const fam = FAMILY[def.family];
  const st = status.get(id);
  const ring = st === "failed" ? "border-red-400 ring-2 ring-red-100" : st === "done" ? "border-emerald-400 ring-2 ring-emerald-100" : st === "waiting" ? "border-amber-400 ring-2 ring-amber-100" : selected ? `${fam.ring} ring-2 ring-blue-100` : "border-zinc-200";
  return (
    <div className={`relative w-60 rounded-2xl border bg-white px-3 py-2.5 shadow-sm ${ring}`}>
      <span className="absolute -top-2.5 -left-2.5 flex size-5 items-center justify-center rounded-full border border-zinc-200 bg-white text-[10px] font-bold text-zinc-600">{order.get(id) ?? "·"}</span>
      {def.family !== "trigger" && <Handle type="target" position={Position.Left} className="!size-3 !border-2 !border-white !bg-zinc-400" />}
      <div className="flex items-start gap-2.5">
        <span className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg ${fam.chip}`}>
          <Icon name={ICONS[def.icon] ?? "spark"} size={16} />
        </span>
        <div className="min-w-0">
          <p className={`text-[10px] font-bold tracking-wide uppercase ${fam.text}`}>{fam.label}</p>
          <p className="truncate text-sm font-semibold">{def.label}</p>
          {data.label && <p className="truncate text-xs text-zinc-500">{data.label}</p>}
          <p className="mt-0.5 line-clamp-2 text-[11px] text-zinc-500">{summary(def, data.config, options)}</p>
        </div>
      </div>
      {def.outputs ? (
        def.outputs.map((o, i) => (
          <div key={o.handle}>
            <Handle id={o.handle} type="source" position={Position.Right} style={{ top: `${((i + 1) * 100) / (def.outputs!.length + 1)}%` }} className={`!size-3 !border-2 !border-white ${o.handle === "no" || o.handle === "timeout" ? "!bg-rose-400" : "!bg-emerald-500"}`} />
            <span className="pointer-events-none absolute -right-1 translate-x-full rounded bg-white/90 px-1 text-[10px] font-semibold text-zinc-500" style={{ top: `calc(${((i + 1) * 100) / (def.outputs!.length + 1)}% - 8px)` }}>
              {o.label}
            </span>
          </div>
        ))
      ) : (
        <Handle type="source" position={Position.Right} className="!size-3 !border-2 !border-white !bg-blue-500" />
      )}
    </div>
  );
}
const nodeTypes = { auto: AutoNode };

const toFlow = (g: Graph): { nodes: FlowNode[]; edges: Edge[] } => ({
  nodes: g.nodes.map((n) => ({ id: n.id, type: "auto", position: n.position, data: { kind: n.kind, label: n.label, notes: n.notes, config: n.config } })),
  edges: g.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.handle ?? null, animated: true })),
});
const toGraph = (nodes: FlowNode[], edges: Edge[]): Graph => ({
  nodes: nodes.map((n) => ({ id: n.id, kind: n.data.kind, label: n.data.label || undefined, notes: n.data.notes || undefined, position: { x: Math.round(n.position.x), y: Math.round(n.position.y) }, config: n.data.config })),
  edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, handle: e.sourceHandle ?? undefined })),
});

function defaults(def: NodeDef): Record<string, unknown> {
  const c: Record<string, unknown> = {};
  for (const f of def.fields) if (f.type === "select" && f.options?.length) c[f.key] = f.options[0].value;
  if (def.kind === "delay" || def.kind === "wait_reply") Object.assign(c, { amount: 1, unit: "hours" });
  if (def.kind === "appt_before") Object.assign(c, { amount: 2, unit: "hours" });
  if (def.kind === "schedule") Object.assign(c, { time: "09:00", days: [1, 2, 3, 4, 5] });
  return c;
}

let seq = 0;
const newId = (kind: string) => `${kind}_${Date.now().toString(36)}${(seq++).toString(36)}`;

export function EditorClient({ id }: { id: number }) {
  return (
    <ReactFlowProvider>
      <Editor id={id} />
    </ReactFlowProvider>
  );
}

function Editor({ id }: { id: number }) {
  const rf = useReactFlow<FlowNode, Edge>();
  const [auto, setAuto] = useState<Automation | null>(null);
  const [missing, setMissing] = useState(false);
  const [options, setOptions] = useState<Options | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [name, setName] = useState("");
  const [saved, setSaved] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [testJid, setTestJid] = useState("");
  const [testText, setTestText] = useState("");
  const [run, setRun] = useState<Run | null>(null);
  const [journal, setJournal] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const [a, o] = await Promise.all([
      fetch(`/api/automations/${id}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(`/api/automations/options`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    if (o) setOptions(o as Options);
    if (!a) return setMissing(true);
    const automation = (a as { automation: Automation }).automation;
    const flow = toFlow(automation.graph);
    setAuto(automation);
    setName(automation.name);
    setNodes(flow.nodes);
    setEdges(flow.edges);
    setSaved(JSON.stringify({ name: automation.name, graph: automation.graph }));
    setTimeout(() => rf.fitView({ padding: 0.3, maxZoom: 1 }), 50);
  }, [id, rf, setNodes, setEdges]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const graph = useMemo(() => toGraph(nodes, edges), [nodes, edges]);
  const dirty = !!auto && JSON.stringify({ name, graph }) !== saved;

  // Numéros des blocs dans l'ordre du parcours (déclencheurs d'abord).
  const order = useMemo(() => {
    const m = new Map<string, number>();
    const queue = graph.nodes.filter((n) => nodeDef(n.kind)?.family === "trigger").map((n) => n.id);
    while (queue.length) {
      const cur = queue.shift()!;
      if (m.has(cur)) continue;
      m.set(cur, m.size + 1);
      queue.push(...graph.edges.filter((e) => e.source === cur).map((e) => e.target));
    }
    for (const n of graph.nodes) if (!m.has(n.id)) m.set(n.id, m.size + 1);
    return m;
  }, [graph]);

  const status = useMemo(() => {
    const m = new Map<string, string>();
    if (run) for (const s of run.steps) m.set(s.nodeId, s.status);
    return m;
  }, [run]);

  // Suivi du test en cours.
  useEffect(() => {
    if (!run || !["running"].includes(run.status)) return;
    const t = setTimeout(async () => {
      const r = await fetch(`/api/automations/runs/${run.id}`, { cache: "no-store" }).catch(() => null);
      if (r?.ok) setRun(((await r.json()) as { run: Run }).run);
    }, 800);
    return () => clearTimeout(t);
  }, [run]);

  async function save(extra: Partial<{ enabled: boolean; settings: AutomationSettings; description: string | null }> = {}): Promise<boolean> {
    setBusy(true);
    setError(null);
    const r = await fetch(`/api/automations/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, graph, ...extra }) });
    const d = (await r.json().catch(() => ({}))) as { automation?: Automation; error?: string };
    setBusy(false);
    if (!r.ok || !d.automation) {
      setError(d.error ?? "Enregistrement impossible.");
      return false;
    }
    setAuto(d.automation);
    setSaved(JSON.stringify({ name: d.automation.name, graph: d.automation.graph }));
    return true;
  }

  async function toggle() {
    if (!auto) return;
    if (await save({ enabled: !auto.enabled })) setNotice(auto.enabled ? "Automatisation mise en pause." : "Automatisation activée : elle se lance dès que son déclencheur se produit.");
  }

  async function test(real: boolean) {
    if (dirty && !(await save())) return;
    const problems = graphProblems(graph);
    if (problems.length) return setError(problems[0]);
    if (real && !confirm("Exécuter pour de vrai ? Les messages seront envoyés et les modifications appliquées.")) return;
    setError(null);
    const r = await fetch(`/api/automations/${id}/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jid: testJid || null, test: !real, text: testText || undefined }) });
    const d = (await r.json().catch(() => ({}))) as { runId?: number; error?: string };
    if (!r.ok || !d.runId) return setError(d.error ?? "Exécution impossible.");
    setJournal(true);
    const rr = await fetch(`/api/automations/runs/${d.runId}`, { cache: "no-store" }).catch(() => null);
    if (rr?.ok) setRun(((await rr.json()) as { run: Run }).run);
  }

  function addNode(def: NodeDef, position?: { x: number; y: number }) {
    const from = selected ? nodes.find((n) => n.id === selected) : null;
    const pos =
      position ??
      (from
        ? { x: from.position.x + 320, y: from.position.y + edges.filter((e) => e.source === from.id).length * 150 }
        : rf.screenToFlowPosition({ x: (wrapper.current?.getBoundingClientRect().left ?? 0) + 200, y: (wrapper.current?.getBoundingClientRect().top ?? 0) + 160 }));
    const node: FlowNode = { id: newId(def.kind), type: "auto", position: pos, data: { kind: def.kind, config: defaults(def) } };
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), { ...node, selected: true }]);
    // Relie automatiquement au bloc sélectionné (première sortie libre).
    if (from && def.family !== "trigger" && !position) {
      const fromDef = nodeDef(from.data.kind);
      const handle = fromDef?.outputs?.find((o) => !edges.some((e) => e.source === from.id && e.sourceHandle === o.handle))?.handle ?? fromDef?.outputs?.[0]?.handle ?? null;
      setEdges((es) => addEdge({ id: `e_${from.id}_${node.id}_${handle ?? "out"}`, source: from.id, target: node.id, sourceHandle: handle, animated: true }, es));
    }
    setSelected(node.id);
    // Le nouveau bloc est centré à l'écran (sinon il peut apparaître sous le panneau de réglage).
    setTimeout(() => rf.setCenter(pos.x + 120, pos.y + 50, { zoom: rf.getZoom(), duration: 300 }), 60);
  }

  const onConnect = useCallback(
    (c: Connection) => setEdges((es) => addEdge({ ...c, id: `e_${c.source}_${c.target}_${c.sourceHandle ?? "out"}`, animated: true }, es.filter((e) => !(e.source === c.source && e.target === c.target && (e.sourceHandle ?? null) === (c.sourceHandle ?? null))))),
    [setEdges],
  );

  function updateNode(nid: string, patch: Partial<NodeData>) {
    setNodes((ns) => ns.map((n) => (n.id === nid ? { ...n, data: { ...n.data, ...patch } } : n)));
  }
  function removeNode(nid: string) {
    setNodes((ns) => ns.filter((n) => n.id !== nid));
    setEdges((es) => es.filter((e) => e.source !== nid && e.target !== nid));
    setSelected(null);
  }

  // Variables proposées : celles des déclencheurs, puis les résultats des étapes précédentes.
  const vars = useMemo<VarItem[]>(() => {
    const out: VarItem[] = [];
    const seen = new Set<string>();
    for (const n of graph.nodes) {
      const def = nodeDef(n.kind);
      if (def?.family !== "trigger") continue;
      for (const v of def.vars ?? []) {
        if (seen.has(v.path)) continue;
        seen.add(v.path);
        out.push({ ...v, group: v.path.startsWith("contact.") ? "Contact" : "Déclencheur" });
      }
    }
    for (const n of graph.nodes) {
      const def = nodeDef(n.kind);
      if (!def || def.family === "trigger" || n.id === selected) continue;
      for (const v of def.vars ?? []) out.push({ path: `nodes.${n.id}.${v.path}`, label: v.label, group: `Étape ${order.get(n.id)} · ${n.label || def.label}` });
    }
    out.push({ path: "now", label: "Date et heure actuelles", group: "Général" });
    return out;
  }, [graph, selected, order]);

  const sel = nodes.find((n) => n.id === selected) ?? null;
  const selDef = sel ? nodeDef(sel.data.kind) : null;
  const q = search.trim().toLowerCase();
  const palette = NODES.filter((n) => !q || n.label.toLowerCase().includes(q) || n.description.toLowerCase().includes(q));
  const families: [string, string][] = [
    ["trigger", "Déclencheurs"],
    ["action", "Actions"],
    ["logic", "Logique"],
  ];

  if (missing) {
    return (
      <main className="px-8 py-10">
        <p className="font-semibold">Cette automatisation n&apos;existe pas ou a été supprimée.</p>
        <Link href="/automatisations" className="mt-2 inline-block text-sm text-blue-700 hover:underline">
          ‹ Retour aux automatisations
        </Link>
      </main>
    );
  }

  return (
    <Ctx.Provider value={{ options, order, status }}>
      <main className="flex h-screen min-h-0 flex-col">
        {/* Barre du haut */}
        <div className="flex flex-wrap items-center gap-3 border-b border-zinc-200 bg-white/90 px-5 py-3 backdrop-blur">
          <Link href="/automatisations" className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100" aria-label="Retour">
            ‹
          </Link>
          <input value={name} onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-transparent px-2 py-1 text-lg font-bold hover:border-zinc-200 focus:border-blue-400 focus:outline-none" />
          {auto && (
            <button onClick={toggle} disabled={busy} className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${auto.enabled ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>
              <span className={`relative h-4 w-7 rounded-full transition ${auto.enabled ? "bg-emerald-500" : "bg-zinc-300"}`}>
                <span className={`absolute top-0.5 size-3 rounded-full bg-white transition ${auto.enabled ? "left-3.5" : "left-0.5"}`} />
              </span>
              {auto.enabled ? "Activée" : "En pause"}
            </button>
          )}
          <span className="text-xs text-zinc-400">{dirty ? "Modifications non enregistrées" : "Enregistré"}</span>
          <Link href={`/automatisations/${id}/historique`} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm hover:bg-zinc-50">
            Historique
          </Link>
          <button onClick={() => setSettingsOpen(true)} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm hover:bg-zinc-50">
            Paramètres
          </button>
          <button onClick={() => void load()} disabled={!dirty} className="rounded-lg px-3 py-1.5 text-sm text-zinc-500 hover:bg-zinc-50 disabled:opacity-40">
            Annuler
          </button>
          <button onClick={() => void save().then((ok) => ok && setNotice("Enregistré."))} disabled={busy || !dirty} className="rounded-md bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            Enregistrer
          </button>
        </div>
        {(error || notice) && (
          <div className={`flex items-center justify-between px-5 py-2 text-sm ${error ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`}>
            <span>{error ?? notice}</span>
            <button onClick={() => (setError(null), setNotice(null))} className="px-2" aria-label="Fermer">
              ×
            </button>
          </div>
        )}

        <div className="flex min-h-0 flex-1">
          {/* Palette */}
          {paletteOpen ? (
            <aside className="flex w-72 shrink-0 flex-col border-r border-zinc-200 bg-white">
              <div className="flex items-center justify-between px-4 pt-3">
                <p className="text-sm font-semibold">Blocs</p>
                <button onClick={() => setPaletteOpen(false)} className="text-zinc-400 hover:text-zinc-700" aria-label="Masquer les blocs">
                  ‹
                </button>
              </div>
              <div className="px-4 py-2">
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un bloc…" className="w-full rounded-lg border border-zinc-200 px-3 py-1.5 text-sm" />
                <p className="mt-1.5 text-[11px] text-zinc-400">Clique pour ajouter (relié au bloc sélectionné) ou glisse sur le canevas.</p>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
                {families.map(([fam, title]) => {
                  const items = palette.filter((n) => n.family === fam);
                  if (!items.length) return null;
                  const groups = [...new Set(items.map((n) => n.group))];
                  return (
                    <div key={fam} className="mt-2">
                      <p className={`px-1 text-[11px] font-bold tracking-wide uppercase ${FAMILY[fam].text}`}>{title}</p>
                      {fam === "trigger" && <p className="px-1 text-[11px] text-zinc-400">L&apos;automatisation démarre quand N&apos;IMPORTE LEQUEL de ses déclencheurs se produit (10 au maximum).</p>}
                      {groups.map((g) => (
                        <div key={g}>
                          <p className="mt-2 px-1 text-[10px] font-semibold tracking-wide text-zinc-400 uppercase">{g}</p>
                          {items
                            .filter((n) => n.group === g)
                            .map((n) => (
                              <button
                                key={n.kind}
                                draggable
                                onDragStart={(e) => e.dataTransfer.setData("application/auto-node", n.kind)}
                                onClick={() => addNode(n)}
                                className="mt-1 flex w-full items-start gap-2 rounded-xl border border-zinc-200 px-2 py-2 text-left hover:border-blue-200 hover:bg-blue-50/40"
                              >
                                <span className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg ${FAMILY[n.family].chip}`}>
                                  <Icon name={ICONS[n.icon] ?? "spark"} size={14} />
                                </span>
                                <span>
                                  <span className="block text-sm font-medium">{n.label}</span>
                                  <span className="block text-[11px] leading-snug text-zinc-500">{n.description}</span>
                                </span>
                              </button>
                            ))}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </aside>
          ) : (
            <button onClick={() => setPaletteOpen(true)} className="shrink-0 border-r border-zinc-200 bg-white px-2 text-xs font-semibold text-zinc-500 [writing-mode:vertical-rl] hover:text-blue-700">
              › Blocs
            </button>
          )}

          {/* Canevas */}
          <div
            ref={wrapper}
            className="relative min-w-0 flex-1 bg-zinc-50"
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
            }}
            onDrop={(e) => {
              e.preventDefault();
              const def = nodeDef(e.dataTransfer.getData("application/auto-node"));
              if (def) addNode(def, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
            }}
          >
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_, n) => setSelected(n.id)}
              onPaneClick={() => setSelected(null)}
              onNodesDelete={(ds) => ds.some((d) => d.id === selected) && setSelected(null)}
              deleteKeyCode={["Backspace", "Delete"]}
              defaultEdgeOptions={{ animated: true }}
              minZoom={0.3}
              maxZoom={1.5}
              proOptions={{ hideAttribution: true }}
              style={{ background: "#f8fafc", colorScheme: "light" }}
            >
              <Background gap={20} size={1} bgColor="#f8fafc" color="#cbd5e1" />
              <Controls showInteractive={false} />
            </ReactFlow>
            {auto && !nodes.length && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="max-w-sm rounded-2xl border border-dashed border-zinc-300 bg-white/90 px-6 py-6 text-center">
                  <p className="font-semibold">Commence par un déclencheur</p>
                  <p className="mt-1 text-sm text-zinc-500">Choisis dans la colonne de gauche l&apos;événement qui lance l&apos;automatisation, puis ajoute les actions à la suite.</p>
                </div>
              </div>
            )}

            {/* Barre de test */}
            <div className="absolute bottom-4 left-1/2 z-10 flex w-[min(760px,calc(100%-2rem))] -translate-x-1/2 flex-wrap items-center gap-2 rounded-2xl border border-zinc-200 bg-white px-3 py-2 shadow-lg">
              <span className="text-xs font-semibold text-zinc-500">Tester avec</span>
              <select value={testJid} onChange={(e) => setTestJid(e.target.value)} className="max-w-48 rounded-lg border border-zinc-200 px-2 py-1 text-xs">
                <option value="">Sans contact</option>
                {(options?.contacts ?? []).map((c) => (
                  <option key={c.jid} value={c.jid}>
                    {c.name} ({c.channel})
                  </option>
                ))}
              </select>
              <input value={testText} onChange={(e) => setTestText(e.target.value)} placeholder="Message d'exemple (facultatif)" className="min-w-32 flex-1 rounded-lg border border-zinc-200 px-2 py-1 text-xs" />
              <button onClick={() => test(false)} className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700 hover:bg-violet-100" title="Rien n'est envoyé ni modifié">
                Simulation
              </button>
              <button onClick={() => test(true)} className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700">
                Exécuter pour de vrai
              </button>
              {run && (
                <button onClick={() => setJournal((x) => !x)} className="rounded-lg border border-zinc-200 px-2 py-1 text-xs hover:bg-zinc-50">
                  Journal
                </button>
              )}
              {run && (
                <button onClick={() => (setRun(null), setJournal(false))} className="rounded-lg px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-50" title="Effacer les couleurs du test">
                  Réinitialiser
                </button>
              )}
            </div>
            {journal && run && (
              <div className="absolute right-4 bottom-20 z-10 max-h-[60%] w-96 overflow-y-auto rounded-2xl border border-zinc-200 bg-zinc-50 p-4 shadow-xl">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-semibold">Journal du test</p>
                  <button onClick={() => setJournal(false)} className="text-zinc-400 hover:text-zinc-700" aria-label="Fermer">
                    ×
                  </button>
                </div>
                <RunDetail run={run} />
              </div>
            )}
          </div>

          {/* Panneau de réglage du bloc */}
          {sel && selDef && (
            <aside className="flex w-96 shrink-0 flex-col border-l border-zinc-200 bg-white">
              <div className="flex items-start gap-3 border-b border-zinc-200 px-4 py-3">
                <span className={`flex size-9 items-center justify-center rounded-xl ${FAMILY[selDef.family].chip}`}>
                  <Icon name={ICONS[selDef.icon] ?? "spark"} size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`text-[10px] font-bold tracking-wide uppercase ${FAMILY[selDef.family].text}`}>{FAMILY[selDef.family].label}</p>
                  <p className="font-semibold">{selDef.label}</p>
                </div>
                <button onClick={() => setSelected(null)} className="text-zinc-400 hover:text-zinc-700" aria-label="Fermer">
                  ×
                </button>
              </div>
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
                <p className="text-xs text-zinc-500">{selDef.description}</p>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-600">Libellé (facultatif)</label>
                  <input value={sel.data.label ?? ""} onChange={(e) => updateNode(sel.id, { label: e.target.value })} placeholder={selDef.label} className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm" />
                </div>
                {selDef.fields
                  .filter((f) => !f.showIf || f.showIf.values.includes(String(sel.data.config[f.showIf.key] ?? "")))
                  .map((f) => (
                    <FieldInput key={f.key} f={f} value={sel.data.config[f.key]} options={options} vars={vars} onChange={(v) => updateNode(sel.id, { config: { ...sel.data.config, [f.key]: v } })} />
                  ))}
                {sel.data.kind === "webhook" && (
                  <div className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                    <p className="font-semibold">Adresse du webhook (POST, JSON)</p>
                    <code className="mt-1 block break-all">{`${options?.baseUrl ?? ""}/api/public/automations/${auto?.webhookKey ?? ""}`}</code>
                    <button onClick={() => navigator.clipboard.writeText(`${options?.baseUrl ?? ""}/api/public/automations/${auto?.webhookKey ?? ""}`)} className="mt-1.5 font-semibold underline">
                      Copier
                    </button>
                    <p className="mt-1.5 text-blue-800">Si les données contiennent « phone » ou « email », le contact correspondant est retrouvé. Toutes les données sont disponibles avec {"{{trigger.body.…}}"}. L&apos;automatisation doit être activée.</p>
                  </div>
                )}
                {sel.data.kind === "manual" && <p className="rounded-xl bg-zinc-50 px-3 py-2 text-xs text-zinc-600">Lance-la avec la barre « Tester avec » en bas du canevas, en choisissant le contact.</p>}
                {selDef.vars && selDef.family !== "trigger" && (
                  <div className="rounded-xl bg-zinc-50 px-3 py-2 text-[11px] text-zinc-500">
                    Résultat réutilisable dans les étapes suivantes :{" "}
                    {selDef.vars.map((v) => (
                      <code key={v.path} className="mr-1 rounded bg-white px-1">{`{{nodes.${sel.id}.${v.path}}}`}</code>
                    ))}
                  </div>
                )}
                {selDef.outputs && <p className="text-[11px] text-zinc-500">Relie chaque sortie ({selDef.outputs.map((o) => `« ${o.label} »`).join(" et ")}) au bloc à exécuter dans ce cas.</p>}
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-600">Notes</label>
                  <textarea value={sel.data.notes ?? ""} onChange={(e) => updateNode(sel.id, { notes: e.target.value })} rows={2} placeholder="Pour ton équipe (non visible par les contacts)" className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm" />
                </div>
              </div>
              <div className="border-t border-zinc-200 px-4 py-3">
                <button onClick={() => removeNode(sel.id)} className="w-full rounded-lg border border-red-200 py-2 text-sm font-medium text-red-600 hover:bg-red-50">
                  Supprimer le bloc
                </button>
              </div>
            </aside>
          )}
        </div>

        {settingsOpen && auto && <SettingsModal auto={auto} onClose={() => setSettingsOpen(false)} onSave={async (s, description) => (await save({ settings: s, description })) && setSettingsOpen(false)} />}
      </main>
    </Ctx.Provider>
  );
}

function SettingsModal({ auto, onClose, onSave }: { auto: Automation; onClose: () => void; onSave: (s: AutomationSettings, description: string | null) => void }) {
  const [s, setS] = useState<AutomationSettings>(auto.settings);
  const [description, setDescription] = useState(auto.description ?? "");
  const row = (key: "reentry" | "stopOnReply" | "quietHours", title: string, help: string) => (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-zinc-200 px-4 py-3">
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-zinc-500">{help}</span>
      </span>
      <input type="checkbox" checked={s[key]} onChange={(e) => setS({ ...s, [key]: e.target.checked })} className="mt-1 size-4 accent-blue-600" />
    </label>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-[0_0_20px_rgba(0,0,0,0.1)]" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-medium text-zinc-800">Paramètres de l&apos;automatisation</h2>
        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-zinc-600">Description</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="À quoi sert cette automatisation (pour ton équipe)" className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm" />
          </div>
          {row("reentry", "Autoriser la réentrée", "Activé : un contact repasse dans l'automatisation à chaque déclenchement. Désactivé : une seule fois par contact.")}
          {row("stopOnReply", "Arrêter à la réponse", "Si le contact écrit pendant un délai, l'exécution s'arrête pour lui. Idéal pour les séquences de relance.")}
          {row("quietHours", "Respecter les heures creuses", "Aucun message entre 20 h et 8 h (heure de Paris) : ils partent à 8 h. Les autres étapes ne sont pas retardées.")}
          <div className="rounded-xl border border-zinc-200 px-4 py-3">
            <label className="flex cursor-pointer items-start justify-between gap-4">
              <span>
                <span className="block text-sm font-semibold">Exécuter uniquement pendant ces heures</span>
                <span className="block text-xs text-zinc-500">En dehors de la plage, le déclencheur est ignoré. Une fin avant le début = plage de nuit.</span>
              </span>
              <input type="checkbox" checked={s.activeHours.enabled} onChange={(e) => setS({ ...s, activeHours: { ...s.activeHours, enabled: e.target.checked } })} className="mt-1 size-4 accent-blue-600" />
            </label>
            {s.activeHours.enabled && (
              <div className="mt-2 flex items-center gap-2 text-sm">
                De <input type="time" value={s.activeHours.start} onChange={(e) => setS({ ...s, activeHours: { ...s.activeHours, start: e.target.value } })} className="rounded-lg border border-zinc-200 px-2 py-1" />
                à <input type="time" value={s.activeHours.end} onChange={(e) => setS({ ...s, activeHours: { ...s.activeHours, end: e.target.value } })} className="rounded-lg border border-zinc-200 px-2 py-1" />
              </div>
            )}
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-zinc-200 px-4 py-2 text-sm">
            Annuler
          </button>
          <button onClick={() => onSave(s, description.trim() || null)} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

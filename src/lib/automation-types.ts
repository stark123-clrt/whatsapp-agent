/**
 * Automatisations : catalogue des déclencheurs, actions et blocs logiques, partagé par le moteur (serveur)
 * et l'éditeur visuel (navigateur). Chaque bloc décrit ses champs : l'éditeur affiche le formulaire tout seul.
 */

export type Family = "trigger" | "action" | "logic";

export type FieldType =
  | "text"
  | "textarea"
  | "number"
  | "select"
  | "toggle"
  | "tag"
  | "agent"
  | "stage"
  | "taskType"
  | "eventType"
  | "list"
  | "time"
  | "days"
  | "keyvalue";

export type Field = {
  key: string;
  label: string;
  type: FieldType;
  help?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
  vars?: boolean; // accepte des variables {{…}}
  required?: boolean;
  optional?: boolean; // laisse le choix « N'importe lequel »
  emptyLabel?: string; // texte du choix vide (sinon « N'importe lequel »)
  showIf?: { key: string; values: string[] };
};

export type NodeDef = {
  kind: string;
  family: Family;
  group: string;
  label: string;
  description: string;
  icon: string; // nom d'icône (éditeur)
  fields: Field[];
  outputs?: { handle: string; label: string }[]; // sorties nommées (sinon une sortie « out »)
  vars?: { path: string; label: string }[]; // variables produites (déclencheur ou résultat de l'étape)
  needsContact?: boolean;
  sends?: boolean; // envoie un message au contact (heures creuses, « ne pas déranger »)
};

export type GraphNode = { id: string; kind: string; label?: string; notes?: string; position: { x: number; y: number }; config: Record<string, unknown> };
export type GraphEdge = { id: string; source: string; target: string; handle?: string };
export type Graph = { nodes: GraphNode[]; edges: GraphEdge[] };

export type AutomationSettings = {
  reentry: boolean;
  stopOnReply: boolean;
  quietHours: boolean;
  activeHours: { enabled: boolean; start: string; end: string };
};

export const DEFAULT_AUTOMATION_SETTINGS: AutomationSettings = {
  reentry: true,
  stopOnReply: false,
  quietHours: false,
  activeHours: { enabled: false, start: "09:00", end: "18:00" },
};

export type Automation = {
  id: number;
  name: string;
  description: string | null;
  enabled: boolean;
  folder: string | null;
  graph: Graph;
  settings: AutomationSettings;
  webhookKey: string;
  createdAt: number;
  updatedAt: number;
  runs?: number;
  lastRunAt?: number | null;
  failed?: number;
};

export type RunStatus = "running" | "waiting" | "success" | "failed" | "cancelled";
export type RunStep = { nodeId: string; label: string; kind: string; status: "done" | "failed" | "skipped" | "waiting"; at: number; output?: unknown; error?: string };
export type Run = {
  id: number;
  automationId: number;
  status: RunStatus;
  trigger: string;
  jid: string | null;
  contactName: string | null;
  data: Record<string, unknown>;
  steps: RunStep[];
  test: boolean;
  error: string | null;
  resumeAt: number | null;
  startedAt: number;
  finishedAt: number | null;
};

export const RUN_STATUS: Record<RunStatus, { label: string; tone: string }> = {
  running: { label: "En cours", tone: "blue" },
  waiting: { label: "En attente", tone: "amber" },
  success: { label: "Réussie", tone: "emerald" },
  failed: { label: "Échouée", tone: "red" },
  cancelled: { label: "Annulée", tone: "zinc" },
};

const CHANNELS = [
  { value: "", label: "Tous les canaux" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "instagram", label: "Instagram" },
  { value: "web", label: "Widget du site" },
];
const UNITS = [
  { value: "minutes", label: "minutes" },
  { value: "hours", label: "heures" },
  { value: "days", label: "jours" },
];
const ON_OFF = [
  { value: "on", label: "Activer" },
  { value: "off", label: "Désactiver" },
];

const CONTACT_VARS = [
  { path: "contact.name", label: "Nom du contact" },
  { path: "contact.firstName", label: "Prénom" },
  { path: "contact.phone", label: "Téléphone" },
  { path: "contact.email", label: "E-mail" },
  { path: "contact.channel", label: "Canal" },
  { path: "contact.tags", label: "Tags" },
  { path: "contact.link", label: "Lien de la discussion" },
];

export const NODES: NodeDef[] = [
  // ---------- Déclencheurs ----------
  {
    kind: "message_in",
    family: "trigger",
    group: "Messagerie",
    label: "Message entrant",
    description: "Un contact envoie un message, sur n'importe quel canal.",
    icon: "message",
    fields: [
      { key: "channel", label: "Canal", type: "select", options: CHANNELS },
      { key: "agentId", label: "Agent (facultatif)", type: "agent", optional: true, help: "Seulement les discussions gérées par cet agent." },
      { key: "contains", label: "Contient le texte (facultatif)", type: "text", placeholder: "prix, tarif, combien", help: "Plusieurs mots séparés par des virgules : il suffit d'un seul." },
      { key: "regex", label: "Expression régulière (facultatif)", type: "text", placeholder: "^stop$" },
    ],
    vars: [...CONTACT_VARS, { path: "message.text", label: "Texte du message" }],
    needsContact: true,
  },
  {
    kind: "message_out",
    family: "trigger",
    group: "Messagerie",
    label: "Message envoyé",
    description: "Un message part vers un contact : de l'IA ou de l'équipe.",
    icon: "send",
    fields: [
      {
        key: "sender",
        label: "Expéditeur",
        type: "select",
        options: [
          { value: "", label: "Tous" },
          { value: "ai", label: "L'IA" },
          { value: "human", label: "L'équipe" },
        ],
      },
      { key: "channel", label: "Canal", type: "select", options: CHANNELS },
    ],
    vars: [...CONTACT_VARS, { path: "message.text", label: "Texte du message" }, { path: "message.sender", label: "Expéditeur" }],
    needsContact: true,
  },
  {
    kind: "contact_new",
    family: "trigger",
    group: "Contacts",
    label: "Nouveau contact",
    description: "Une nouvelle personne vous écrit pour la première fois.",
    icon: "userPlus",
    fields: [{ key: "channel", label: "Canal", type: "select", options: CHANNELS }],
    vars: CONTACT_VARS,
    needsContact: true,
  },
  {
    kind: "tag_added",
    family: "trigger",
    group: "Contacts",
    label: "Tag appliqué",
    description: "Un tag est ajouté à un contact (par l'IA, l'équipe ou une automatisation).",
    icon: "tag",
    fields: [{ key: "tag", label: "Tag", type: "tag", optional: true, help: "Vide : n'importe quel tag." }],
    vars: [...CONTACT_VARS, { path: "trigger.tag", label: "Tag ajouté" }],
    needsContact: true,
  },
  {
    kind: "tag_removed",
    family: "trigger",
    group: "Contacts",
    label: "Tag retiré",
    description: "Un tag est retiré d'un contact.",
    icon: "tag",
    fields: [{ key: "tag", label: "Tag", type: "tag", optional: true, help: "Vide : n'importe quel tag." }],
    vars: [...CONTACT_VARS, { path: "trigger.tag", label: "Tag retiré" }],
    needsContact: true,
  },
  {
    kind: "deal_created",
    family: "trigger",
    group: "Opportunités",
    label: "Opportunité créée",
    description: "Une nouvelle opportunité est ajoutée à un pipeline.",
    icon: "deal",
    fields: [{ key: "stageId", label: "Étape (facultatif)", type: "stage", optional: true }],
    vars: [...CONTACT_VARS, { path: "deal.title", label: "Titre de l'opportunité" }, { path: "deal.value", label: "Valeur (€)" }, { path: "deal.stage", label: "Étape" }],
  },
  {
    kind: "deal_stage",
    family: "trigger",
    group: "Opportunités",
    label: "Étape de l'opportunité modifiée",
    description: "Une opportunité change d'étape.",
    icon: "deal",
    fields: [{ key: "stageId", label: "Nouvelle étape (facultatif)", type: "stage", optional: true, help: "Vide : n'importe quel changement d'étape." }],
    vars: [
      ...CONTACT_VARS,
      { path: "deal.title", label: "Titre de l'opportunité" },
      { path: "deal.value", label: "Valeur (€)" },
      { path: "trigger.fromStage", label: "Étape quittée" },
      { path: "trigger.toStage", label: "Nouvelle étape" },
    ],
  },
  {
    kind: "appt_booked",
    family: "trigger",
    group: "Rendez-vous",
    label: "Rendez-vous pris",
    description: "Un nouveau rendez-vous est réservé (IA, équipe ou page publique).",
    icon: "calendar",
    fields: [{ key: "typeId", label: "Type de rendez-vous (facultatif)", type: "eventType", optional: true }],
    vars: [...CONTACT_VARS, { path: "appointment.when", label: "Date et heure" }, { path: "appointment.type", label: "Type" }, { path: "appointment.name", label: "Nom indiqué" }],
  },
  {
    kind: "appt_cancelled",
    family: "trigger",
    group: "Rendez-vous",
    label: "Rendez-vous annulé",
    description: "Un rendez-vous est annulé.",
    icon: "calendar",
    fields: [{ key: "typeId", label: "Type de rendez-vous (facultatif)", type: "eventType", optional: true }],
    vars: [...CONTACT_VARS, { path: "appointment.when", label: "Date et heure" }, { path: "appointment.type", label: "Type" }],
  },
  {
    kind: "appt_rescheduled",
    family: "trigger",
    group: "Rendez-vous",
    label: "Rendez-vous reprogrammé",
    description: "Un rendez-vous est déplacé à un autre créneau.",
    icon: "calendar",
    fields: [{ key: "typeId", label: "Type de rendez-vous (facultatif)", type: "eventType", optional: true }],
    vars: [...CONTACT_VARS, { path: "appointment.when", label: "Nouveau créneau" }, { path: "trigger.previousWhen", label: "Ancien créneau" }, { path: "appointment.type", label: "Type" }],
  },
  {
    kind: "appt_before",
    family: "trigger",
    group: "Rendez-vous",
    label: "Avant un rendez-vous",
    description: "Un moment précis avant chaque rendez-vous confirmé, pour les rappels.",
    icon: "clock",
    fields: [
      { key: "amount", label: "Combien de temps avant", type: "number", placeholder: "2" },
      { key: "unit", label: "Unité", type: "select", options: UNITS },
      { key: "typeId", label: "Type de rendez-vous (facultatif)", type: "eventType", optional: true },
    ],
    vars: [...CONTACT_VARS, { path: "appointment.when", label: "Date et heure" }, { path: "appointment.type", label: "Type" }],
  },
  {
    kind: "task_created",
    family: "trigger",
    group: "Tâches",
    label: "Tâche créée",
    description: "Une tâche est créée, éventuellement d'un type précis.",
    icon: "task",
    fields: [{ key: "typeId", label: "Type de tâche (facultatif)", type: "taskType", optional: true }],
    vars: [...CONTACT_VARS, { path: "task.title", label: "Titre de la tâche" }, { path: "task.priority", label: "Priorité" }],
  },
  {
    kind: "task_done",
    family: "trigger",
    group: "Tâches",
    label: "Tâche terminée",
    description: "Une tâche passe dans une étape terminée.",
    icon: "task",
    fields: [],
    vars: [...CONTACT_VARS, { path: "task.title", label: "Titre de la tâche" }],
  },
  {
    kind: "channel_disconnected",
    family: "trigger",
    group: "Compte",
    label: "Canal déconnecté",
    description: "WhatsApp ou Instagram se déconnecte.",
    icon: "plug",
    fields: [
      {
        key: "channel",
        label: "Canal",
        type: "select",
        options: [
          { value: "", label: "Tous" },
          { value: "whatsapp", label: "WhatsApp" },
          { value: "instagram", label: "Instagram" },
        ],
      },
    ],
    vars: [{ path: "trigger.channel", label: "Canal" }, { path: "trigger.reason", label: "Raison" }],
  },
  {
    kind: "channel_connected",
    family: "trigger",
    group: "Compte",
    label: "Canal connecté",
    description: "WhatsApp ou Instagram termine sa connexion.",
    icon: "plug",
    fields: [
      {
        key: "channel",
        label: "Canal",
        type: "select",
        options: [
          { value: "", label: "Tous" },
          { value: "whatsapp", label: "WhatsApp" },
          { value: "instagram", label: "Instagram" },
        ],
      },
    ],
    vars: [{ path: "trigger.channel", label: "Canal" }],
  },
  {
    kind: "schedule",
    family: "trigger",
    group: "Général",
    label: "Planifié",
    description: "À heure fixe : chaque jour, certains jours, ou toutes les X heures.",
    icon: "clock",
    fields: [
      {
        key: "mode",
        label: "Fréquence",
        type: "select",
        options: [
          { value: "daily", label: "Chaque jour" },
          { value: "weekly", label: "Certains jours de la semaine" },
          { value: "interval", label: "Toutes les X heures" },
        ],
      },
      { key: "time", label: "Heure (Paris)", type: "time", showIf: { key: "mode", values: ["daily", "weekly", ""] } },
      { key: "days", label: "Jours", type: "days", showIf: { key: "mode", values: ["weekly"] } },
      { key: "hours", label: "Toutes les (heures)", type: "number", placeholder: "6", showIf: { key: "mode", values: ["interval"] } },
    ],
    vars: [{ path: "trigger.date", label: "Date du jour" }],
  },
  {
    kind: "webhook",
    family: "trigger",
    group: "Général",
    label: "Webhook",
    description: "Un autre site ou outil (formulaire, Zapier, Make…) appelle l'adresse de l'automatisation.",
    icon: "webhook",
    fields: [],
    vars: [...CONTACT_VARS, { path: "trigger.body", label: "Données reçues (JSON)" }],
  },
  {
    kind: "manual",
    family: "trigger",
    group: "Général",
    label: "Exécution manuelle",
    description: "Seulement quand tu cliques sur « Exécuter », pour un contact choisi.",
    icon: "play",
    fields: [],
    vars: CONTACT_VARS,
  },

  // ---------- Actions ----------
  {
    kind: "send_message",
    family: "action",
    group: "Messagerie",
    label: "Envoyer un message",
    description: "Envoie un texte au contact, sur le canal par lequel il est arrivé.",
    icon: "send",
    fields: [{ key: "text", label: "Message", type: "textarea", vars: true, required: true, placeholder: "Bonjour {{contact.firstName}} !" }],
    vars: [{ path: "text", label: "Message envoyé" }],
    needsContact: true,
    sends: true,
  },
  {
    kind: "ai_followup",
    family: "action",
    group: "Messagerie",
    label: "Envoyer un suivi IA",
    description: "L'agent du contact rédige un message avec son ton, à partir de la conversation et de tes consignes.",
    icon: "sparkles",
    fields: [{ key: "instructions", label: "Consignes pour l'IA", type: "textarea", vars: true, required: true, placeholder: "Relance gentiment le contact sur le devis envoyé." }],
    vars: [{ path: "text", label: "Message rédigé" }],
    needsContact: true,
    sends: true,
  },
  {
    kind: "add_tag",
    family: "action",
    group: "Contacts",
    label: "Ajouter un tag",
    description: "Applique un tag au contact (il est créé s'il n'existe pas).",
    icon: "tag",
    fields: [{ key: "tag", label: "Tag", type: "tag", required: true }],
    needsContact: true,
  },
  {
    kind: "remove_tag",
    family: "action",
    group: "Contacts",
    label: "Retirer un tag",
    description: "Retire un tag du contact.",
    icon: "tag",
    fields: [{ key: "tag", label: "Tag", type: "tag", required: true }],
    needsContact: true,
  },
  {
    kind: "set_ai",
    family: "action",
    group: "Contacts",
    label: "Activer/désactiver l'IA",
    description: "Active ou met en pause l'IA pour ce contact seulement.",
    icon: "bot",
    fields: [{ key: "mode", label: "IA", type: "select", options: ON_OFF }],
    needsContact: true,
  },
  {
    kind: "set_dnd",
    family: "action",
    group: "Contacts",
    label: "Mode « Ne pas déranger »",
    description: "Plus aucun message automatique n'est envoyé à ce contact (ou l'inverse).",
    icon: "moon",
    fields: [{ key: "mode", label: "Ne pas déranger", type: "select", options: ON_OFF }],
    needsContact: true,
  },
  {
    kind: "assign_agent",
    family: "action",
    group: "Contacts",
    label: "Assigner un agent IA",
    description: "Confie le contact à un autre agent : il prend le relais dès le prochain message.",
    icon: "bot",
    fields: [{ key: "agentId", label: "Agent", type: "agent", required: true }],
    needsContact: true,
  },
  {
    kind: "update_contact",
    family: "action",
    group: "Contacts",
    label: "Mettre à jour le contact",
    description: "Change le nom ou l'e-mail, ou ajoute une note.",
    icon: "user",
    fields: [
      { key: "name", label: "Nom (facultatif)", type: "text", vars: true },
      { key: "email", label: "E-mail (facultatif)", type: "text", vars: true },
      { key: "note", label: "Ajouter une note (facultatif)", type: "textarea", vars: true },
    ],
    needsContact: true,
  },
  {
    kind: "add_to_list",
    family: "action",
    group: "Contacts",
    label: "Ajouter à une liste",
    description: "Ajoute le contact à une de tes listes manuelles.",
    icon: "list",
    fields: [{ key: "listId", label: "Liste", type: "list", required: true }],
    needsContact: true,
  },
  {
    kind: "create_task",
    family: "action",
    group: "Tâches",
    label: "Créer une tâche",
    description: "Crée une tâche, liée au contact s'il y en a un.",
    icon: "task",
    fields: [
      { key: "title", label: "Titre", type: "text", vars: true, required: true, placeholder: "Rappeler {{contact.name}}" },
      { key: "description", label: "Description", type: "textarea", vars: true },
      { key: "typeId", label: "Type", type: "taskType", optional: true, emptyLabel: "Aucun type" },
      {
        key: "priority",
        label: "Priorité",
        type: "select",
        options: [
          { value: "none", label: "Aucune" },
          { value: "low", label: "Basse" },
          { value: "medium", label: "Moyenne" },
          { value: "high", label: "Haute" },
          { value: "urgent", label: "Urgente" },
        ],
      },
      { key: "dueDays", label: "Échéance dans (jours)", type: "number", placeholder: "1" },
    ],
    vars: [{ path: "taskId", label: "Identifiant de la tâche" }],
  },
  {
    kind: "create_deal",
    family: "action",
    group: "Opportunités",
    label: "Créer une opportunité",
    description: "Ajoute une opportunité dans un pipeline, liée au contact.",
    icon: "deal",
    fields: [
      { key: "title", label: "Titre", type: "text", vars: true, required: true, placeholder: "{{contact.name}}" },
      { key: "stageId", label: "Étape", type: "stage", required: true },
      { key: "value", label: "Valeur (€)", type: "number" },
    ],
    vars: [{ path: "dealId", label: "Identifiant de l'opportunité" }],
  },
  {
    kind: "move_deal",
    family: "action",
    group: "Opportunités",
    label: "Changer l'étape de l'opportunité",
    description: "Déplace l'opportunité du déclencheur, sinon la plus récente du contact.",
    icon: "deal",
    fields: [{ key: "stageId", label: "Nouvelle étape", type: "stage", required: true }],
  },
  {
    kind: "cancel_appt",
    family: "action",
    group: "Rendez-vous",
    label: "Annuler le rendez-vous",
    description: "Annule le rendez-vous du déclencheur, sinon le prochain du contact.",
    icon: "calendar",
    fields: [],
  },
  {
    kind: "email_team",
    family: "action",
    group: "Divers",
    label: "Envoyer un e-mail",
    description: "Envoie un e-mail rédigé par toi, à toi ou à ton équipe.",
    icon: "mail",
    fields: [
      { key: "to", label: "Destinataire", type: "text", vars: true, required: true, placeholder: "toi@exemple.fr" },
      { key: "subject", label: "Objet", type: "text", vars: true, required: true },
      { key: "body", label: "Message", type: "textarea", vars: true, required: true },
    ],
  },
  {
    kind: "alert_human",
    family: "action",
    group: "Divers",
    label: "Alerter un humain",
    description: "Prévient l'équipe (WhatsApp et e-mail, selon les préférences de chacun) et crée une tâche.",
    icon: "bell",
    fields: [{ key: "reason", label: "Motif", type: "text", vars: true, placeholder: "Le client demande un humain" }],
    needsContact: true,
  },
  {
    kind: "http",
    family: "action",
    group: "Intégrations",
    label: "Requête HTTP",
    description: "Appelle l'adresse d'un autre outil (Zapier, Make, Google Sheets, ton CRM…).",
    icon: "webhook",
    fields: [
      {
        key: "method",
        label: "Méthode",
        type: "select",
        options: ["POST", "GET", "PUT", "PATCH", "DELETE"].map((m) => ({ value: m, label: m })),
      },
      { key: "url", label: "Adresse (URL)", type: "text", vars: true, required: true, placeholder: "https://hooks.zapier.com/…" },
      { key: "headers", label: "En-têtes", type: "keyvalue" },
      { key: "body", label: "Corps (JSON)", type: "textarea", vars: true, placeholder: '{ "nom": "{{contact.name}}" }', showIf: { key: "method", values: ["POST", "PUT", "PATCH", ""] } },
    ],
    vars: [
      { path: "status", label: "Code de réponse" },
      { path: "body", label: "Réponse" },
    ],
  },
  {
    kind: "log",
    family: "action",
    group: "Divers",
    label: "Noter un événement",
    description: "Écrit une ligne dans l'historique de l'exécution.",
    icon: "note",
    fields: [{ key: "text", label: "Texte", type: "text", vars: true, required: true }],
  },

  // ---------- Logique ----------
  {
    kind: "condition",
    family: "logic",
    group: "Logique",
    label: "Condition",
    description: "Vérifie une condition, puis prend le chemin « Oui » ou « Non ».",
    icon: "branch",
    fields: [
      { key: "left", label: "Valeur à vérifier", type: "text", vars: true, required: true, placeholder: "{{message.text}}" },
      {
        key: "op",
        label: "Condition",
        type: "select",
        options: [
          { value: "contains", label: "contient" },
          { value: "not_contains", label: "ne contient pas" },
          { value: "equals", label: "est égal à" },
          { value: "not_equals", label: "est différent de" },
          { value: "gt", label: "est supérieur à" },
          { value: "lt", label: "est inférieur à" },
          { value: "empty", label: "est vide" },
          { value: "not_empty", label: "n'est pas vide" },
          { value: "has_tag", label: "le contact a le tag" },
          { value: "not_tag", label: "le contact n'a pas le tag" },
        ],
      },
      { key: "right", label: "Comparer à", type: "text", vars: true, showIf: { key: "op", values: ["contains", "not_contains", "equals", "not_equals", "gt", "lt", "has_tag", "not_tag", ""] } },
    ],
    outputs: [
      { handle: "yes", label: "Oui" },
      { handle: "no", label: "Non" },
    ],
    vars: [{ path: "result", label: "Résultat (oui/non)" }],
  },
  {
    kind: "ai_step",
    family: "logic",
    group: "Logique",
    label: "Étape IA",
    description: "Pose une question à l'IA (classer, résumer, extraire…) et utilise sa réponse dans la suite.",
    icon: "sparkles",
    fields: [
      { key: "prompt", label: "Consigne", type: "textarea", vars: true, required: true, placeholder: "Le message « {{message.text}} » parle-t-il de prix ? Réponds seulement oui ou non." },
      { key: "history", label: "Donner la conversation à l'IA", type: "toggle" },
    ],
    vars: [{ path: "text", label: "Réponse de l'IA" }],
  },
  {
    kind: "delay",
    family: "logic",
    group: "Contrôle du flux",
    label: "Délai",
    description: "Attend un certain temps avant l'étape suivante.",
    icon: "hourglass",
    fields: [
      { key: "amount", label: "Durée", type: "number", required: true, placeholder: "1" },
      { key: "unit", label: "Unité", type: "select", options: UNITS },
    ],
  },
  {
    kind: "wait_reply",
    family: "logic",
    group: "Contrôle du flux",
    label: "Attendre une réponse",
    description: "Attend que le contact réponde. Sinon, prend le chemin « Pas de réponse ».",
    icon: "hourglass",
    fields: [
      { key: "amount", label: "Attendre au maximum", type: "number", required: true, placeholder: "1" },
      { key: "unit", label: "Unité", type: "select", options: UNITS },
    ],
    outputs: [
      { handle: "replied", label: "A répondu" },
      { handle: "timeout", label: "Pas de réponse" },
    ],
    vars: [{ path: "reply", label: "Réponse du contact" }],
    needsContact: true,
  },
];

export const nodeDef = (kind: string) => NODES.find((n) => n.kind === kind) ?? null;

export const UNIT_MS: Record<string, number> = { minutes: 60_000, hours: 3_600_000, days: 86_400_000 };
export const durationMs = (amount: unknown, unit: unknown) => Math.max(0, Number(amount) || 0) * (UNIT_MS[String(unit || "minutes")] ?? 60_000);

/** Remplace {{chemin.vers.valeur}} par la valeur du contexte (vide si absente). */
export function fillTemplate(text: string, ctx: Record<string, unknown>): string {
  return text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, path: string) => {
    const v = path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), ctx);
    if (v === undefined || v === null) return "";
    return typeof v === "object" ? JSON.stringify(v) : String(v);
  });
}

/** Problèmes à corriger avant d'activer (déclencheur manquant, champ obligatoire vide…). */
export function graphProblems(graph: Graph): string[] {
  const out: string[] = [];
  const triggers = graph.nodes.filter((n) => nodeDef(n.kind)?.family === "trigger");
  if (!triggers.length) out.push("Ajoute un déclencheur.");
  if (triggers.length > 10) out.push("10 déclencheurs au maximum.");
  if (graph.nodes.length - triggers.length === 0) out.push("Ajoute au moins une action.");
  for (const n of graph.nodes) {
    const def = nodeDef(n.kind);
    if (!def) {
      out.push(`Bloc inconnu : ${n.kind}`);
      continue;
    }
    for (const f of def.fields) {
      if (!f.required) continue;
      const v = n.config[f.key];
      if (v === undefined || v === null || String(v).trim() === "") out.push(`« ${n.label || def.label} » : ${f.label.toLowerCase()} manquant.`);
    }
  }
  return out;
}

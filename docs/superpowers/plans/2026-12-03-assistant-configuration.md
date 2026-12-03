# Assistant de configuration — plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** un assistant plein écran (`/assistant`) qui construit, question après question, un agent IA en pause, puis le lance sur les vrais clients.

**Architecture :**
- La logique des étapes est pure et testable : quelles étapes, dans quel ordre, quand on peut continuer, quelle consigne de rédaction. Elle vit dans `src/lib/onboarding-flow.ts`.
- L'état de l'assistant est rangé dans `app_settings` (clé `onboarding`), derrière une petite API.
- L'agent est créé par la route existante `POST /api/agents`, avec quelques options en plus.
- Les étapes 11 à 13 affichent les onglets existants de l'agent.

**Tech Stack :** Next.js 16.4 (App Router ; lire `node_modules/next/dist/docs/` avant d'écrire une route), React 19, Tailwind 4, `node:sqlite`, Node 26 (`node --test` lit le TypeScript directement).

**Spec :** `docs/superpowers/specs/2026-12-03-assistant-configuration-design.md`

## Global Constraints

- Aucun nouveau paquet npm.
- Interface en français, en tutoiement, comme le reste de Stark.
- Style Jampack déjà en place :
  - sarcelle `blue-600` ; cartes `rounded-lg border border-zinc-200 bg-white`, sans ombre ;
  - champs de 38 px `rounded-md border-zinc-300 focus:border-blue-600` ;
  - bouton principal `rounded-md bg-blue-600 text-white` ; Retour `rounded-md bg-[#6f6f6f] text-white` ;
  - icônes Tabler (`Icon` / `MenuIcon` de `src/app/icons.tsx`), **jamais d'emoji** ;
  - mode sombre géré par les variables (ne pas écrire de couleurs en dur hors palette).
- « Plus pro » (demande de l'utilisateur) :
  - transition douce entre étapes (fondu et léger glissement de 150 ms) ;
  - la touche Entrée vaut « Continuer » quand c'est possible ;
  - indicateur discret « Enregistré » après chaque sauvegarde ;
  - sur chaque carte de choix : icône dans une pastille, titre, sous-titre, coche sarcelle quand elle est choisie ;
  - largeur de contenu `max-w-3xl` centrée ;
  - le bouton Continuer explique pourquoi il est bloqué (texte gris à côté, comme `missing` dans `new-agent-modal.tsx`).
- Copie fixée par la spec :
  - bouton final : « Lancer mon agent IA » ;
  - sortie : « Quitter l'assistant ? » avec « Continuer », « Plus tard » et « Ne plus afficher » ;
  - reprise : « Reprendre là où tu t'étais arrêté » ou « Recommencer » ;
  - lien du menu : « Assistant de configuration », section Studio IA.
- Ne jamais supprimer d'agent ni de données depuis l'assistant.
- Pas de commit ni de push sans l'accord de l'utilisateur : chaque tâche se termine par une vérification, pas par un commit.

## Review Focus

1. **Recharger la page au milieu de l'assistant** : l'utilisateur revient à la même étape, avec ses réponses et le même agent (pas de deuxième agent). Test dans la tâche 2.
2. **Revenir à l'étape « site web » après la création de l'agent** : le même agent est réutilisé. Test dans la tâche 3.
3. **Changer la réponse de l'étape 2 après avoir choisi une mission** : la mission devenue impossible est effacée et Continuer se rebloque. Test dans la tâche 1.
4. **Lancer alors que tous les canaux appartiennent à un autre agent** : un avertissement s'affiche, et le lancement marche quand même. Test dans la tâche 1 (`channelOwners`).
5. **Lancer pendant que les pages se lisent encore** : le lancement marche, et la rédaction continue en arrière-plan. Vérification manuelle dans la tâche 8.

---

### Task 1: Logique des étapes (pure)

**Files:**
- Create: `src/lib/onboarding-flow.ts` (aucun import, sauf des types)
- Test: `src/lib/onboarding-flow.test.ts`

**Interfaces — Produces:**
```ts
export type Sector = "premium" | "realestate" | "ecommerce" | "saas" | "creators" | "education" | "agency" | "other";
export type Starter = "customer" | "me";
export type Mission = "support" | "comment_dm" | "reactivation" | "lead_followup" | "reviews";
export type Booking = "none" | "link" | "ai";
export type Volume = "lt10" | "10to50" | "gt50";
export type StepId = "sector" | "starter" | "mission" | "booking" | "calendar" | "availability" | "contacts" | "website" | "today" | "channel" | "meet" | "followups" | "test" | "launch";
export type Day = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export type OnboardingAnswers = {
  sector?: Sector; starter?: Starter; mission?: Mission; booking?: Booking; bookingLink?: string;
  timezone?: string; days?: Record<Day, { on: boolean; start: string; end: string }>;
  channelsToday?: string[]; volume?: Volume; agency?: boolean; alertPhone?: string;
  eventTypeId?: number; // type de rendez-vous déjà créé par l'assistant
};
export type OnboardingState = { agentId: number | null; step: StepId; answers: OnboardingAnswers; done: boolean; dismissed: boolean };
export const MISSIONS: Record<Mission, { starter: Starter; soon?: boolean }>;  // comment_dm: soon
export function stepsFor(a: OnboardingAnswers): StepId[];
export function setAnswer<K extends keyof OnboardingAnswers>(a: OnboardingAnswers, key: K, value: OnboardingAnswers[K]): OnboardingAnswers; // efface la mission devenue impossible
export function blockedReason(step: StepId, a: OnboardingAnswers, ctx: { agentId: number | null; sourcesPicked: number; channelConnected: boolean }): string | null;
export function roleFor(m: Mission | undefined): "sales" | "support";
export function briefFor(a: OnboardingAnswers): string;  // texte ajouté à la consigne de rédaction
export type Routing = Record<"whatsapp" | "instagram" | "web", number | null>; // null = Automatique, 0 = Personne
export function channelOwners(routing: Routing, defaultAgentId: number | null, newAgentId: number): Record<keyof Routing, number | null>; // id de l'autre agent qui gère le canal, ou null si libre
export function weeklyFrom(days: NonNullable<OnboardingAnswers["days"]>): Record<string, [string, string][]>; // format Weekly de appointments.ts : "0" = dimanche … "6" = samedi
```

- [ ] **Step 1 : écrire les tests** (`node:test` + `node:assert/strict`) :
  - `stepsFor({})` → `["sector","starter","mission","booking","website","today","channel","meet","followups","test","launch"]`.
  - `stepsFor({booking:"ai"})` contient `"calendar","availability"` juste après `"booking"`.
  - `stepsFor({mission:"reactivation"})` et `stepsFor({volume:"lt10"})` contiennent `"contacts"` juste après `"today"`. `stepsFor({volume:"gt50", mission:"support"})` ne le contient pas.
  - `setAnswer({starter:"customer", mission:"support"}, "starter", "me").mission === undefined`.
  - `blockedReason("mission", {starter:"customer", mission:"comment_dm"}, ctx)` n'est pas nul (carte « Bientôt »).
  - `blockedReason("booking", {booking:"link", bookingLink:""}, ctx)` n'est pas nul ; avec `"https://cal.com/x"`, il est nul.
  - `blockedReason("website", {}, {agentId:null, sourcesPicked:0, channelConnected:false})` n'est pas nul.
  - `blockedReason("channel", {}, {..., channelConnected:false})` vaut `"Connecte au moins un canal pour continuer."`.
  - `roleFor("support") === "support"`, `roleFor("reviews") === "sales"`.
  - `briefFor({sector:"realestate", starter:"me", mission:"reactivation"})` contient `"immobilier"` et `"réactiver"`.
  - `channelOwners({whatsapp:null, instagram:0, web:7}, 3, 9)` → `{whatsapp:3, instagram:null, web:7}`.
  - `channelOwners({whatsapp:null, instagram:9, web:null}, 9, 9)` → tout à `null`.
  - `weeklyFrom({mon:{on:true,start:"09:00",end:"18:00"}, sun:{on:false,start:"10:00",end:"16:00"}, ...})` donne `["1"]` égal à `[["09:00","18:00"]]` et `["0"]` égal à `[]`.
- [ ] **Step 2 :** `node --test src/lib/onboarding-flow.test.ts`. Attendu : les tests ÉCHOUENT (module absent).
- [ ] **Step 3 :** écrire le module. Ordre des étapes : `sector, starter, mission, booking, [calendar, availability], website, today, [contacts], channel, meet, followups, test, launch`. `briefFor` écrit 2 à 4 phrases en français (secteur, qui écrit en premier, mission, et « partage ce lien de réservation : … » si `booking === "link"`).
- [ ] **Step 4 :** `node --test src/lib/onboarding-flow.test.ts`. Attendu : tous les tests PASSENT.

### Task 2: État de l'assistant et API

**Files:**
- Create: `src/lib/onboarding.ts` (`import "server-only"`)
- Create: `src/app/api/onboarding/route.ts`

**Interfaces:**
- Consumes : `OnboardingState`, `StepId` (tâche 1) ; `listAgents()` (`src/lib/kb.ts`).
- Produces :
  - `getOnboarding(): OnboardingState`, `saveOnboarding(patch: Partial<OnboardingState>): OnboardingState` (clé `onboarding` dans `app_settings`, même modèle que `getKey`/`setKey` de `src/lib/broadcasts.ts`) ;
  - `shouldAutoOpen(): boolean`, vrai si `!done && !dismissed && listAgents().length === 0` ;
  - `GET /api/onboarding` → `{ state, autoOpen }` ;
  - `PUT /api/onboarding` avec `Partial<OnboardingState>` → `{ state }` ;
  - `POST /api/onboarding` avec `{ action: "restart" }` → remet `agentId: null, step: "sector", answers: {}` et **garde** l'ancien agent.

- [ ] **Step 1 :** écrire les deux fichiers. `saveOnboarding` valide `step` (doit être un `StepId`) et ne garde que les clés connues de `answers`.
- [ ] **Step 2 :** vérifier avec le serveur local (preview `whatsapp-agent`) :
  - `PUT {step:"booking", answers:{sector:"saas"}}`, puis `GET` : on retrouve les mêmes valeurs ;
  - redémarrer le serveur, puis `GET` : toujours les mêmes valeurs (Review Focus 1) ;
  - `POST {action:"restart"}` : `step === "sector"`, et la liste des agents ne change pas.
- [ ] **Step 3 :** `npx tsc --noEmit` et `npx eslint src/lib/onboarding.ts src/app/api/onboarding`. Attendu : aucune erreur.

### Task 3: Création de l'agent depuis l'assistant

**Files:**
- Modify: `src/app/api/agents/route.ts` (POST)
- Modify: `src/lib/kb.ts` (ajouter `copyPagesToAgent`)
- Modify: `src/lib/knowledge.ts` (`prepareAgent`, `writeAgentInstructions`)

**Interfaces — Produces:**
- `POST /api/agents` accepte en plus :
  - `paused?: boolean` : l'agent est créé avec `status = "paused"` ;
  - `brief?: string` : ajouté à la consigne système de rédaction ;
  - `copyPages?: number[]` : pages existantes à copier ;
  - `agentId?: number` : si l'agent existe déjà, on **ajoute** les sources à cet agent au lieu d'en créer un nouveau (Review Focus 2).
- `copyPagesToAgent(agentId: number, pageIds: number[]): number[]` : seulement les pages `ready`. Une source `document` « Base existante » est créée pour l'agent ; titre, adresse, contenu et FAQ sont copiés (`replacePageFaqs`). La fonction renvoie les nouveaux identifiants de page. Les pages d'origine ne sont pas touchées.
- `prepareAgent(agentId, pageIds, writeInstructions, brief?: string)` et `writeAgentInstructions(agentId, brief?: string)`.

- [ ] **Step 1 :** écrire les modifications. Les pages copiées sont déjà prêtes : seules les nouvelles pages passent par `processAll`. Les instructions sont tout de même rédigées. Si `copyPages` est la seule source, la règle « au moins une page » de `mode: "site"` ne s'applique pas.
- [ ] **Step 2 :** vérifier en local :
  - créer avec `{name:"Test assistant", paused:true, copyPages:[<id d'une page prête>], brief:"…"}` : l'agent est `paused` et la page d'origine appartient toujours à sa source ;
  - rappeler avec `agentId` : aucun nouvel agent n'est créé ;
  - la fenêtre « Nouvel agent » marche comme avant.
- [ ] **Step 3 :** `npx tsc --noEmit` et `npx eslint`. Attendu : aucune erreur.

### Task 4: Lien de réservation externe

**Files:**
- Modify: `src/lib/agent-settings.ts` (`bookingLink: string`, valeur par défaut `""`, gardé par `withDefaults`)
- Modify: les deux endroits qui ajoutent `bookingContext` à la consigne (`src/lib/agent.ts:756`, `src/lib/knowledge.ts:447`)
- Modify: `src/app/agents/[id]/tabs-b.tsx`, carte « Réservations » de `CapabilitiesTab`

- [ ] **Step 1 :** si `bookingLink` est rempli et que `bookAppointments` est désactivé, la consigne dit : « Quand le contact veut un rendez-vous, partage ce lien : <lien> ». Dans `CapabilitiesTab`, remplacer le `<Soon>` « Réservations » par l'interrupteur `bookAppointments` et un champ « Lien de réservation (Calendly, Cal.com…) ».
- [ ] **Step 2 :** vérifier en local : régler un lien dans l'onglet Capacités, puis demander un rendez-vous dans l'onglet Essayer. L'IA donne le lien.
- [ ] **Step 3 :** `npx tsc --noEmit` et `npx eslint`. Attendu : aucune erreur.

### Task 5: Cadre de l'assistant (`/assistant`)

**Files:**
- Create: `src/app/assistant/page.tsx`, `src/app/assistant/wizard.tsx`, `src/app/assistant/ui.tsx`
- Modify: `src/app/sidebar.tsx` (lien dans Studio IA, `href: "/assistant"`, icône `wand`)
- Create: `src/app/onboarding-auto-open.tsx`, rendu dans `src/app/layout.tsx`

**Interfaces — Produces** (pour les tâches 6 à 8) :
```ts
// ui.tsx
export function ChoiceCard(p: { icon: IconName; title: string; text: string; active: boolean; disabled?: string; soon?: boolean; onClick: () => void }): JSX.Element;
export function StepTitle(p: { title: string; subtitle?: string }): JSX.Element;
// wizard.tsx : chaque étape reçoit
export type StepProps = { state: OnboardingState; set: <K extends keyof OnboardingAnswers>(k: K, v: OnboardingAnswers[K]) => void; setAgentId: (id: number) => void; setCtx: (p: Partial<{ sourcesPicked: number; channelConnected: boolean }>) => void };
```

- [ ] **Step 1 :** construire le cadre :
  - `fixed inset-0 z-50`, par-dessus le menu et la barre du haut ;
  - en-tête : icône, « Assistant de configuration », « Étape N sur M », barre segmentée sarcelle, croix ;
  - pied : Retour, raison du blocage, Continuer ;
  - fenêtre « Quitter l'assistant ? » ;
  - au chargement : si `step !== "sector"` ou si `answers` n'est pas vide, afficher l'écran « Reprendre / Recommencer » ;
  - chaque changement est sauvegardé via `PUT /api/onboarding` (300 ms après le dernier changement), puis « Enregistré » s'affiche ;
  - Entrée = Continuer ; transition entre étapes.
  
  Pour l'instant, les étapes affichent seulement leur titre.
- [ ] **Step 2 :** `OnboardingAutoOpen` (client) appelle `GET /api/onboarding`. Si `autoOpen` est vrai et que la page n'est ni publique (`public-paths.ts`) ni `/assistant`, il fait `router.replace("/assistant")`, une seule fois par session de navigateur (`sessionStorage`).
- [ ] **Step 3 :** vérifier dans le navigateur :
  - aller de l'étape 1 à la dernière et revenir ;
  - recharger au milieu : l'écran « Reprendre » apparaît ;
  - « Plus tard » ramène au tableau de bord ;
  - « Ne plus afficher » empêche l'ouverture automatique ;
  - en mode sombre, tout reste lisible.
- [ ] **Step 4 :** `npx tsc --noEmit` et `npx eslint`. Attendu : aucune erreur.

### Task 6: Étapes de questions (1 à 7 et 9)

**Files:**
- Create: `src/app/assistant/steps-questions.tsx` (étapes sector, starter, mission, booking, calendar, availability, contacts, today)

- [ ] **Step 1 :** construire les écrans avec `ChoiceCard`, en reprenant les textes de la spec, sans emoji.
  - Missions impossibles : grisées, avec la raison « Il faut que tu écrives en premier : reviens en arrière et choisis « J'écris à mon client en premier ». »
  - Commentaire vers DM : badge « Bientôt ».
  - Calendar : bouton de connexion Google existant (`/api/google-calendar/connect`, même bouton que `rendez-vous`) et « Ignorer pour le moment ». Si Google n'est pas configuré sur le serveur, afficher le même message que la page Rendez-vous.
  - Availability : un sélecteur de fuseau, et pour chaque jour un interrupteur et deux heures. Par défaut : du lundi au vendredi, 09:00–18:00.
  - Contacts : formulaire d'ajout (nom et numéro, `POST /api/contacts`) avec la liste des contacts ajoutés, « Importer un fichier CSV » marqué « Bientôt », et « Passer ».
  - Today : canaux à cocher (Instagram, WhatsApp, Messenger, SMS, Chat de site web, E-mail, Telegram, Autre, Aucun pour le moment), volume en trois choix, case « Je suis une agence », numéro d'alerte facultatif.
- [ ] **Step 2 :** vérifier dans le navigateur :
  - « L'IA réserve pour moi » ajoute les étapes Calendar et Disponibilités, et la barre passe à « sur 13 » ;
  - « Moins de 10 » ajoute l'étape Contacts ;
  - changer « Qui écrit en premier » efface la mission.
- [ ] **Step 3 :** `npx tsc --noEmit` et `npx eslint`. Attendu : aucune erreur.

### Task 7: Étape site web et création de l'agent (8)

**Files:**
- Create: `src/app/assistant/step-website.tsx`
- Modify: `src/app/agents/new-agent-modal.tsx` (exporter `LANGS`)

**Interfaces — Consumes :** `POST /api/agents` (tâche 3), `GET /api/kb` pour lister les sources et les pages existantes, `POST /api/kb/discover`, `roleFor`, `briefFor`.

- [ ] **Step 1 :** construire l'étape :
  - Si des pages prêtes existent, deux cartes : « Utiliser ma base de connaissances existante » (liste groupée par source, tout coché, recherche, « Tout sélectionner » / « Aucun ») et « Ajouter un nouveau site web ou des fichiers » (même parcours que « Nouvel agent » : adresse, « Trouver des pages », cases à cocher, documents).
  - Langue principale.
  - Bouton « Créer mon agent » : il appelle `POST /api/agents` avec `paused:true`, `brief`, `role` et le nom `Assistant <site>`, ou celui de l'entreprise, puis enregistre l'`agentId`.
  - Quand l'agent existe, l'étape affiche « Agent créé » et la progression (`BuildProgress`), et Continuer se débloque.
- [ ] **Step 2 :** vérifier dans le navigateur :
  - créer avec la base existante : un seul agent en pause, et les pages d'origine sont inchangées ;
  - revenir à l'étape et ajouter un document : toujours un seul agent.
- [ ] **Step 3 :** `npx tsc --noEmit` et `npx eslint`. Attendu : aucune erreur.

### Task 8: Canal, agent, relances, test et lancement (10 à 14)

**Files:**
- Create: `src/app/assistant/steps-agent.tsx` (channel, meet, followups, test)
- Create: `src/app/assistant/step-launch.tsx`
- Create: `src/app/assistant/use-agent.ts` : charge l'agent et fournit des `TabProps` (même logique que `reload` / `update` / `saveNow` dans `src/app/agents/[id]/editor.tsx`)
- Create: `src/app/api/onboarding/launch/route.ts`

**Interfaces:**
- Consumes : `channelOwners`, `TabProps`, `FollowupsTab`, `TryTab`, `InstructionsTab`, `FaqTab`, `WhatsAppConnection`, `InstagramCard`, `GET /api/routing`, `GET /api/widget`.
- Produces : `POST /api/onboarding/launch` avec `{ agentId: number; channels: ("whatsapp"|"instagram"|"web")[] }`. La route :
  1. appelle `setChannelAgent` pour chaque canal listé ;
  2. enregistre les rendez-vous sur l'agent, d'après les réponses de l'assistant :
     - `capabilities.bookAppointments = booking === "ai"` ;
     - `bookingLink = booking === "link" ? bookingLink : ""` ;
     - `hours.timezone = timezone`, si elle est fournie ;
     - si `booking === "ai"` et qu'aucun type n'a encore été créé par l'assistant (`answers.eventTypeId` absent) : `saveEventType(null, { name: "Rendez-vous avec <nom>", weekly: weeklyFrom(days) })`, puis l'id est gardé dans `answers.eventTypeId`. On n'en crée donc jamais deux, et on ne modifie jamais un type existant ;
     - enregistre `testMode=false` sur l'agent ;
  3. passe l'agent en `status="active"` ;
  4. enregistre `done=true` ;
  5. renvoie `{ agent }`.

- [ ] **Step 1 :** construire les étapes.
  - **Channel** : une grille de cartes ; celles que l'utilisateur a cochées à l'étape « today » passent en premier. WhatsApp (QR, `WhatsAppConnection`), Instagram (`InstagramCard`), Widget (lien « Créer mon widget » vers la section existante, plus l'état « connecté » s'il existe au moins un widget). Les autres canaux sont marqués « Bientôt ». Le contexte reçoit `channelConnected = true` dès qu'un canal est connecté.
  - **Meet** : nom de l'agent, sections d'instructions (`InstructionsTab`), vitesse (`speed`), interrupteur `transparency`, activé par défaut.
  - **Followups** : `FollowupsTab`.
  - **Test** : sous-onglets Essayer, Instructions et FAQ (`TryTab`, `InstructionsTab`, `FaqTab`).
- [ ] **Step 2 :** construire l'étape Launch :
  - récapitulatif (nom de l'agent, mission, rendez-vous, canaux) ;
  - pour chaque canal connecté déjà géré par un autre agent : « WhatsApp est déjà géré par X », avec « Laisser X » (par défaut) / « Confier au nouvel agent » ;
  - avertissement si aucun canal ne revient au nouvel agent ;
  - bouton « Lancer mon agent IA » : il appelle `launch`, puis `router.push("/agents/<id>")`.
- [ ] **Step 3 :** vérifier dans le navigateur (WhatsApp est désactivé en local, donc tester avec le widget) :
  - parcours complet ;
  - après le lancement, l'agent est actif, `testMode` vaut `false` et le widget est routé vers lui ;
  - avec un autre agent qui gère déjà le widget et « Laisser X », le routage ne change pas ;
  - lancer pendant que les pages se lisent encore : le lancement marche (Review Focus 5).
- [ ] **Step 4 :** `npx tsc --noEmit`, `npx eslint`, `node --test src/lib/onboarding-flow.test.ts`. Attendu : aucune erreur, tous les tests passent.

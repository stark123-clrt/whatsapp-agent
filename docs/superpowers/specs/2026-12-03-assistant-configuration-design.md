# Assistant de configuration — conception

## Pourquoi

Un client qui ouvre Stark pour la première fois doit pouvoir mettre en ligne un agent IA qui marche, sans connaître les dix onglets de l'agent. MEDIAME a pour cela un assistant plein écran, une question à la fois (app.media-me.fr/onboarding, décrit sur docs.media-me.fr/get-started/onboarding). Stark sait déjà presque tout faire : lire un site, rédiger les instructions, gérer les horaires, les rendez-vous, les relances, les canaux et le test. Il ne manque que le parcours guidé qui enchaîne tout cela dans le bon ordre.

## Objectifs

- Écran plein, une question par écran, barre « Étape N sur M », boutons Retour et Continuer, croix pour quitter.
- S'ouvre tout seul à la première connexion d'un espace sans agent. Reste accessible depuis le menu de gauche, « Assistant de configuration » dans la section Studio IA.
- Construit **un seul agent**, créé **en pause** à l'étape « site web ». Il ne passe actif qu'au bouton final « Lancer mon agent IA ».
- Chaque réponse est enregistrée sur l'agent au fur et à mesure. Après l'assistant, on retrouve tout dans les onglets de l'agent.
- On peut quitter puis reprendre à la même étape, ou recommencer à zéro.
- Les étapes s'adaptent aux réponses, comme chez MEDIAME.

## Non-objectifs

- Pas de nouveaux canaux. Ceux que Stark n'a pas (SMS, Telegram, iMessage, Messenger, e-mail…) s'affichent avec « Bientôt ».
- Pas de « commentaire vers message privé » : la carte s'affiche avec « Bientôt ».
- Pas de crédits bonus.
- La fenêtre « Nouvel agent » ne change pas. Elle reste le moyen rapide de créer un agent de plus.

## Ce qu'il ne faut surtout pas faire

- Mettre un agent en ligne à moitié configuré. Avant « Lancer », l'agent reste en pause.
- Écraser un réglage existant : un canal qui a déjà un agent n'est pas repris sans le dire.
- Dupliquer le code des onglets de l'agent : l'assistant réutilise les mêmes composants et les mêmes routes.

## Approches envisagées

- **A. Parcours qui réutilise l'existant (choisie).** L'agent existe dès l'étape « site web ». Chaque étape écrit dans ses réglages avec les routes actuelles, et les étapes « Relances » et « Tester » affichent les onglets existants de l'agent. Peu de code nouveau, rien en double, reprise facile, puisque l'agent garde la trace de l'étape.
- **B. Assistant indépendant.** Il garde ses réponses de son côté et crée l'agent à la fin. Pas d'agent à moitié fait en cas d'abandon, mais deux fois plus d'écrans à maintenir et une reprise plus compliquée. Écartée.

Choix de l'utilisateur : A.

## Les étapes

Les étapes entre crochets n'apparaissent que sous condition.

1. **Secteur** : 8 cartes (Services haut de gamme, Immobilier, E-commerce, SaaS, Marques sur les réseaux sociaux, Enseignement, Agences, Autres).
2. **Qui écrit en premier ?** « Mon client m'écrit en premier » ou « J'écris à mon client en premier ».
3. **Mission principale.** Les cartes possibles dépendent de l'étape 2 :
   - si le client écrit en premier : Support client, et Commentaire vers DM (« Bientôt ») ;
   - si tu écris en premier : Réactivation de base de données, Suivi de leads, Automatisation des avis.

   Les cartes qui ne correspondent pas à l'étape 2 restent visibles mais grisées, avec la raison, comme chez MEDIAME.
4. **Rendez-vous** : Aucune réservation, Lien de réservation externe (un champ pour coller le lien), ou L'IA réserve pour moi.
5. [L'IA réserve] **Google Agenda** : le bouton de connexion existant, ou « Ignorer pour le moment ».
6. [L'IA réserve] **Disponibilités** : fuseau horaire, et pour chaque jour un interrupteur avec une heure de début et de fin.
7. [Réactivation, ou moins de 10 messages par semaine] **Importer tes contacts** : l'import CSV ou l'ajout à la main des Contacts, ou « Passer ».
8. **Site web et langue.** Deux options : réutiliser la base de connaissances existante, s'il y a déjà des pages, ou lire un nouveau site et ajouter des documents (même parcours que « Nouvel agent »). Choix de la langue principale. **C'est cette étape qui crée l'agent, en pause**, puis lance la lecture des pages et la rédaction des instructions. Continuer reste bloqué tant qu'il n'y a ni page ni document.
9. **Où tes clients t'écrivent aujourd'hui** : canaux à cocher, volume (moins de 10, 10 à 50, plus de 50), case « Je suis une agence », numéro WhatsApp pour les alertes (facultatif). Ces réponses changent seulement l'ordre des étapes suivantes et l'ajout de l'étape 7.
10. **Connecter un canal** : WhatsApp (code QR, écran existant), Instagram (existant), Widget de site web (existant). Les autres canaux sont marqués « Bientôt ». Il faut au moins un canal connecté pour continuer.
11. **Découvre ton agent** : nom, instructions rédigées (modifiables), vitesse de réponse et interrupteur « Dire aux contacts qu'ils parlent à une IA », activé par défaut. Pendant que la lecture des pages tourne encore, on affiche la progression existante.
12. **Relances** : l'onglet Relances de l'agent, affiché dans l'assistant.
13. **Tester et ajuster** : les onglets Essayer, Instructions et FAQ de l'agent, affichés dans l'assistant.
14. **Lancement**. L'écran liste les canaux connectés. Pour chaque canal déjà géré par un autre agent, il affiche « WhatsApp est déjà géré par X » avec un choix : « Laisser X » (par défaut) ou « Confier au nouvel agent ». « Automatique » compte comme géré par l'agent principal, et « Personne » compte comme libre. Si aucun canal ne revient au nouvel agent, un avertissement le dit, sans bloquer le lancement. Le bouton « Lancer mon agent IA » :
    - enregistre tout ;
    - relie les canaux libres et ceux confiés au nouvel agent (`setChannelAgent`) ;
    - **coupe le mode test** (`testMode = false`), pour que l'agent réponde aux vrais clients ;
    - passe l'agent en actif ;
    - ouvre la page de l'agent.

**Ordre réel des étapes** (choix du concepteur, comme chez MEDIAME) : 1 → 2 → 3 → 4 → [5, 6] → 8 → 9 → [7] → 10 → 11 → 12 → 13 → 14. L'import de contacts vient après l'étape 9, car c'est elle qui donne le volume de messages. Les canaux cochés à l'étape 9 ne servent qu'à mettre ces cartes en premier à l'étape 10.

## Comment les réponses s'enregistrent sur l'agent

- **Secteur, qui écrit en premier, mission** : guident la rédaction des instructions. Elles s'ajoutent au message envoyé à l'IA quand elle rédige à partir du site. Le rôle est déduit de la mission : Support client donne support, le reste donne sales.
- **Rendez-vous** :
  - Aucune réservation : `bookAppointments` désactivé.
  - L'IA réserve : `bookAppointments` activé, et un type de rendez-vous est créé (ou repris s'il en existe un) avec les disponibilités de l'étape 6.
  - Lien externe : nouveau réglage sur l'agent, le lien de réservation. L'IA le partage quand c'est utile.
- **Langue, site, documents** : comme `POST /api/agents` aujourd'hui, mais l'agent est créé avec le statut `paused`.
- **Transparence, vitesse, relances** : les réglages existants de l'agent.
- **Canaux** : le routage existant (`setChannelAgent`) au moment du lancement, seulement pour les canaux sans agent.
- **Réponses de l'assistant et étape en cours** : gardées pour la reprise.

## Choix du concepteur (à vérifier en lisant)

- **Réutiliser la base existante** : on ne déplace rien. Les pages choisies, prêtes, et leurs FAQ sont **copiées** dans une nouvelle source qui appartient au nouvel agent, sans les relire et donc sans les refacturer. Les pages d'origine restent à leur agent ou dans la bibliothèque commune. On propose les pages de la bibliothèque commune et celles des autres agents.
- **Recommencer** : l'agent en pause déjà créé est **gardé**, puisque les données ne sont jamais supprimées en silence. L'assistant en crée un nouveau, et on peut supprimer l'ancien depuis la page Agents. Même règle si on revient à l'étape 8 pour changer de site : l'agent existant est réutilisé, et les nouvelles pages s'ajoutent à ses sources.
- **Disponibilités (étape 6)** : l'assistant crée toujours **un nouveau type de rendez-vous**, nommé « Rendez-vous avec <nom de l'agent> », avec ces horaires. Il ne modifie jamais un type existant. Le fuseau choisi va dans les horaires de l'agent. Les types de rendez-vous restent à l'heure de Paris, comme aujourd'hui.
- **Ouverture automatique et « Ne plus afficher »** : réglage de l'espace de travail, pas par utilisateur.

## Reprise et sortie

- La croix demande « Quitter l'assistant ? », avec trois choix : Continuer, Plus tard (tout est gardé), Ne plus afficher.
- En revenant, l'assistant propose « Reprendre là où tu t'étais arrêté » ou « Recommencer ».
- À la première connexion, il ne s'ouvre tout seul que si l'espace n'a aucun agent et qu'on n'a pas choisi « Ne plus afficher ».

## Contraintes

- Next.js 16, React 19, Tailwind 4. Style Jampack, déjà appliqué partout : sarcelle, cartes à plat, icônes Tabler.
- Pas de nouveau paquet npm.
- L'assistant est en français, comme le reste de l'interface.
- WhatsApp est désactivé en local (`WHATSAPP_DISABLED=true`). L'étape « canal » doit donc être testable avec le widget de site web.

## Laissé au développeur

- Où ranger l'état de l'assistant : par exemple une ligne de réglages de l'espace, avec l'agent en cours, l'étape et les réponses.
- Le découpage en composants, et la façon d'afficher les onglets existants dans l'assistant.
- Le texte exact ajouté au message de rédaction pour le secteur, qui écrit en premier et la mission.

import Image from "next/image";
import Link from "next/link";
import { Icon, type IconName } from "../icons";
import { RevealOnScroll } from "./reveal";

/** Délai d'apparition (en ms) pour décaler les éléments les uns après les autres. */
const delay = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

/**
 * Page de présentation de starkhub.tech, montrée aux visiteurs non connectés.
 * Mise en page reprise du template Envato « Cloudly » (licence Elements, projet starkhub.tech),
 * refaite en Tailwind aux couleurs de Stark. Couleurs en dur : la page ne suit pas le mode sombre de l'appli.
 */

/**
 * Lancé dès que la page arrive : toujours en clair, animations d'apparition prêtes, et écran de chargement.
 * L'écran reste au moins 1,6 s (le temps de voir les lettres tourner), part au chargement complet de la page,
 * et au plus tard après 5 s. L'état passe par <html data-preloader> : React ne touche pas à cet attribut.
 */
const PAGE_SCRIPT = `(function(){var d=document.documentElement;d.removeAttribute("data-theme");d.classList.add("reveal-ready");
if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
d.setAttribute("data-preloader","on");var t0=Date.now(),ended=false;
function end(){if(ended)return;ended=true;d.setAttribute("data-preloader","loaded");setTimeout(function(){d.setAttribute("data-preloader","gone")},1100)}
function ready(){setTimeout(end,Math.max(0,1600-(Date.now()-t0)))}
if(document.readyState==="complete")ready();else addEventListener("load",ready);setTimeout(end,5000)})()`;

const HEADLINE = "Répondez à tous vos clients WhatsApp et Instagram, même la nuit.";

const NAV = [
  { href: "#fonctionnalites", label: "Fonctionnalités" },
  { href: "#fonctionnement", label: "Fonctionnement" },
  { href: "#faq", label: "Questions" },
];

const CHANNELS: { icon: IconName; label: string }[] = [
  { icon: "chat", label: "WhatsApp" },
  { icon: "instagram", label: "Instagram" },
  { icon: "globe", label: "Chat de votre site" },
  { icon: "calendar", label: "Google Agenda" },
];

const OFFERS: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "chat",
    title: "Un agent qui connaît votre entreprise",
    text: "Il lit votre site, vos produits et vos prix, puis répond comme votre meilleur vendeur, de jour comme de nuit.",
  },
  {
    icon: "megaphone",
    title: "Des diffusions WhatsApp maîtrisées",
    text: "Envois au compte-gouttes, messages variés, horaires respectés et désinscription « STOP » prise en compte.",
  },
  {
    icon: "instagram",
    title: "Instagram qui travaille pour vous",
    text: "Publications et stories avec vos vrais produits, réponses aux commentaires et suivi des nouveaux abonnés.",
  },
];

const STEPS = [
  { n: "01", title: "Connectez vos canaux", text: "WhatsApp, Instagram et le chat de votre site, en quelques minutes avec l'assistant de configuration." },
  { n: "02", title: "Formez votre agent", text: "Donnez l'adresse de votre site : il apprend vos produits, vos prix et vos réponses habituelles." },
  { n: "03", title: "Gardez la main", text: "L'agent répond, vous voyez tout. Il vous passe le relais dès qu'un client demande un humain." },
];

const FAQ = [
  {
    q: "L'agent répond-il sans aucun contrôle ?",
    a: "Non. Vous choisissez sur quels canaux et pour quels numéros il répond, vous pouvez le mettre en pause à tout moment, et chaque réponse reste visible dans la messagerie.",
  },
  {
    q: "Que se passe-t-il quand un client veut parler à quelqu'un ?",
    a: "L'agent s'arrête sur cette conversation, vous recevez une alerte et vous reprenez l'échange vous-même, au même endroit.",
  },
  {
    q: "Faut-il des compétences techniques ?",
    a: "Non. Un assistant vous guide étape par étape : canal, agent, relances et premier test, sans une ligne de code.",
  },
  {
    q: "Pour quelles entreprises ?",
    a: "Boutiques en ligne, marques, salons, agences et indépendants qui reçoivent des messages clients chaque jour et veulent y répondre vite.",
  },
  {
    q: "Comment obtenir un accès ?",
    a: "Stark Marketing est ouvert sur invitation pendant la phase pilote. Une fois invité, vous vous connectez avec votre compte Google ou votre e-mail.",
  },
];

function Check({ children, d = 0 }: { children: React.ReactNode; d?: number }) {
  return (
    <li data-reveal style={delay(d)} className="flex gap-3">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#007d88] text-white">
        <Icon name="check" size={12} />
      </span>
      <span className="text-[15px] leading-relaxed text-zinc-600">{children}</span>
    </li>
  );
}

/** Bulle de conversation pour les aperçus de la messagerie. */
function Bubble({ from, children, meta, d = 0 }: { from: "client" | "agent" | "human"; children: React.ReactNode; meta: string; d?: number }) {
  const mine = from !== "client";
  return (
    <div data-reveal={mine ? "right" : "left"} style={delay(d)} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-snug ${
          mine ? "rounded-br-md bg-[#007d88] text-white" : "rounded-bl-md bg-zinc-100 text-zinc-800"
        }`}
      >
        {children}
      </div>
      <span className="mt-1 text-[11px] text-zinc-400">{meta}</span>
    </div>
  );
}

/** Aperçu : une conversation WhatsApp où l'agent répond puis passe la main. */
function ConversationPreview() {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white shadow-[0_24px_60px_-30px_rgba(0,70,77,0.35)]">
      <div className="flex items-center gap-3 border-b border-zinc-100 px-5 py-4">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e6f2f3] text-sm font-semibold text-[#00646d]">SL</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-zinc-900">Sarah L.</p>
          <p className="text-xs text-zinc-500">WhatsApp · il y a 2 min</p>
        </div>
        <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-700">Humain demandé</span>
      </div>
      <div className="space-y-3 px-5 py-5">
        <Bubble from="client" meta="22:41" d={300}>
          Bonjour, la robe en lin existe en taille M ?
        </Bubble>
        <Bubble from="agent" meta="Agent · 22:41" d={900}>
          Bonsoir Sarah ! Oui, il reste 3 robes en M, en beige et en vert sauge. Voulez-vous le lien pour commander ?
        </Bubble>
        <Bubble from="client" meta="22:43" d={1500}>
          Je préfère parler à quelqu&apos;un pour un échange.
        </Bubble>
        <div data-reveal style={delay(2000)} className="flex items-center gap-2 py-1 text-[11px] text-zinc-400">
          <span className="h-px flex-1 bg-zinc-100" />
          L&apos;agent passe la main à l&apos;équipe
          <span className="h-px flex-1 bg-zinc-100" />
        </div>
        <Bubble from="human" meta="Camille · 08:12" d={2500}>Bonjour Sarah, je m&apos;en occupe : quel article souhaitez-vous échanger ?</Bubble>
      </div>
    </div>
  );
}

/** Aperçu : une diffusion WhatsApp en cours. */
function BroadcastPreview() {
  const rows = [
    ["Envoyés", "312 / 480", 65],
    ["Lus", "241", 77],
    ["Réponses", "58", 19],
  ] as const;
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-[0_24px_60px_-30px_rgba(0,70,77,0.35)]">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-zinc-900">Soldes d&apos;hiver — clientes fidèles</p>
          <p className="mt-0.5 text-xs text-zinc-500">Diffusion WhatsApp · 3 variantes de message</p>
        </div>
        <span className="flex items-center gap-1.5 rounded-full bg-[#e6f2f3] px-2.5 py-1 text-[11px] font-medium text-[#00646d]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#007d88]" />
          En cours
        </span>
      </div>
      <div className="mt-6 space-y-4">
        {rows.map(([label, value, pct]) => (
          <div key={label}>
            <div className="flex justify-between text-xs">
              <span className="text-zinc-500">{label}</span>
              <span className="font-medium text-zinc-800">{value}</span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-zinc-100">
              <div data-bar className="h-full rounded-full bg-[#007d88]" style={{ width: `${pct}%`, "--w": `${pct}%` } as React.CSSProperties} />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl bg-zinc-50 p-3">
          <p className="text-zinc-500">Rythme</p>
          <p className="mt-0.5 font-medium text-zinc-800">1 message / 40 s</p>
        </div>
        <div className="rounded-xl bg-zinc-50 p-3">
          <p className="text-zinc-500">Horaires</p>
          <p className="mt-0.5 font-medium text-zinc-800">9 h – 19 h</p>
        </div>
      </div>
      <p className="mt-4 text-xs text-zinc-500">4 personnes ont répondu « STOP » : elles ne recevront plus rien.</p>
    </div>
  );
}

/** Aperçu : les opportunités par étape. */
function PipelinePreview() {
  const cols = [
    { name: "Nouveau", items: ["Julie M. · Robe lin", "Hugo P. · Devis"] },
    { name: "Intéressé", items: ["Nadia K. · 2 articles"] },
    { name: "Gagné", items: ["Sarah L. · Échange", "Léa B. · 89 €"] },
  ];
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-[0_24px_60px_-30px_rgba(0,70,77,0.35)]">
      <p className="text-sm font-semibold text-zinc-900">Opportunités</p>
      <div className="mt-4 grid grid-cols-3 gap-3">
        {cols.map((c) => (
          <div key={c.name} className="rounded-xl bg-zinc-50 p-2.5">
            <p className="px-1 text-[11px] font-medium text-zinc-500">
              {c.name} · {c.items.length}
            </p>
            <div className="mt-2 space-y-2">
              {c.items.map((it) => (
                <div key={it} className="rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-[11px] leading-snug text-zinc-700">
                  {it}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {["client fidèle", "taille M", "relance demain"].map((t) => (
          <span key={t} className="rounded-full bg-[#e6f2f3] px-2.5 py-1 text-[11px] text-[#00646d]">
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}

function Feature({
  title,
  text,
  points,
  preview,
  reverse = false,
}: {
  title: string;
  text: string;
  points: string[];
  preview: React.ReactNode;
  reverse?: boolean;
}) {
  return (
    <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-20">
      {/* Le visuel arrive sur le côté puis flotte doucement (float-bob-y du template). */}
      <div data-reveal={reverse ? "right" : "left"} className={reverse ? "lg:order-2" : ""}>
        <div className="float-bob-y">{preview}</div>
      </div>
      <div className={reverse ? "lg:order-1" : ""}>
        <h3 data-reveal className="text-3xl font-bold tracking-tight text-zinc-900 sm:text-[2.1rem] sm:leading-tight">
          {title}
        </h3>
        <p data-reveal style={delay(150)} className="mt-4 text-lg leading-relaxed text-zinc-600">
          {text}
        </p>
        <ul className="mt-7 space-y-3.5">
          {points.map((p, i) => (
            <Check key={p} d={300 + i * 150}>
              {p}
            </Check>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function Landing() {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto scroll-smooth bg-white text-zinc-900">
      {/* Toujours en clair, même si le navigateur a gardé le mode sombre de l'appli ; active les animations d'apparition. */}
      <script dangerouslySetInnerHTML={{ __html: PAGE_SCRIPT }} />
      <RevealOnScroll />
      {/* Écran de chargement (template Cloudly) ; affiché seulement si le script ci-dessus a tourné. */}
      <div className="preloader" aria-hidden>
        <div className="preloader-content">
          <div className="preloader-spinner" />
          <div className="preloader-letters">
            {"STARK".split("").map((l, i) => (
              <span key={i} className="preloader-letter" data-letter={l} style={delay(i * 200)}>
                {l}
              </span>
            ))}
          </div>
          <p className="preloader-caption">Chargement</p>
        </div>
        <div className="preloader-panels">
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>
      {/* Bandeau sarcelle : en-tête et accroche */}
      <div className="relative overflow-hidden rounded-b-[2.5rem] bg-[#007d88] pb-[18rem] sm:pb-[26rem] lg:pb-[30rem]">
        <div
          aria-hidden
          className="hero-grid absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage: "linear-gradient(rgba(255,255,255,.7) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.7) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
            maskImage: "radial-gradient(ellipse at 50% 0%, black 30%, transparent 75%)",
          }}
        />
        {/* Halo lumineux qui respire lentement derrière le titre */}
        <div aria-hidden className="pointer-events-none absolute top-24 left-1/2 h-[28rem] w-[56rem] -translate-x-1/2 rounded-full bg-white/10 blur-3xl" />
        <header className="hero-header relative mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white">
              <Image src="/brand/symbol.png" alt="" width={26} height={26} className="h-6 w-auto" priority />
            </span>
            <span className="text-xl font-bold tracking-tight text-white">Stark</span>
          </Link>
          <nav className="hidden items-center gap-8 md:flex">
            {NAV.map((n) => (
              <a key={n.href} href={n.href} className="text-sm font-medium text-white/80 transition hover:text-white">
                {n.label}
              </a>
            ))}
          </nav>
          <Link href="/login" className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-[#00646d] transition hover:bg-[#e6f2f3]">
            Se connecter
          </Link>
        </header>

        <section className="relative mx-auto max-w-4xl px-6 pt-14 text-center sm:pt-20">
          <h1 className="text-4xl leading-[1.1] font-bold tracking-tight text-white sm:text-6xl" aria-label={HEADLINE}>
            {HEADLINE.split(" ").map((w, i) => (
              <span key={i} aria-hidden>
                <span className="hero-word" style={delay(250 + i * 70)}>
                  {w}
                </span>{" "}
              </span>
            ))}
          </h1>
          <p className="hero-up mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-white/80" style={delay(1000)}>
            Stark réunit WhatsApp, Instagram et le chat de votre site dans une seule messagerie. Un agent formé sur votre entreprise répond en quelques
            secondes, et vous reprenez la main quand vous voulez.
          </p>
          <div className="hero-up mt-9 flex flex-wrap justify-center gap-3" style={delay(1200)}>
            <Link
              href="/login"
              className="group inline-flex items-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-[#00646d] shadow-sm transition hover:-translate-y-0.5 hover:bg-[#e6f2f3] hover:shadow-lg"
            >
              Accéder à mon espace
              <span aria-hidden className="transition group-hover:translate-x-1">
                →
              </span>
            </Link>
            <a
              href="#fonctionnalites"
              className="inline-flex items-center rounded-full border border-white/40 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              Voir les fonctionnalités
            </a>
          </div>
        </section>
      </div>

      {/* Capture du produit, à cheval sur le bandeau */}
      <div className="relative mx-auto -mt-[16rem] max-w-6xl px-4 sm:-mt-[24rem] sm:px-6 lg:-mt-[28rem]">
        <div
          className="hero-shot relative overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-[0_40px_100px_-40px_rgba(0,40,45,0.55)]"
          style={delay(1350)}
        >
          <span
            aria-hidden
            className="hero-shine pointer-events-none absolute inset-y-0 left-0 z-10 w-1/3 bg-gradient-to-r from-transparent via-white/50 to-transparent"
            style={delay(2600)}
          />
          <div className="flex items-center gap-2 border-b border-zinc-100 bg-zinc-50 px-4 py-3">
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
            <span className="ml-3 rounded-md bg-white px-3 py-1 text-xs text-zinc-500">starkhub.tech</span>
          </div>
          <Image
            src="/landing/tableau-de-bord.png"
            alt="Tableau de bord de Stark Marketing : messages reçus, réponses de l'agent, réponses humaines et temps de réponse"
            width={1917}
            height={863}
            priority
            className="h-auto w-full"
          />
        </div>
      </div>

      {/* Canaux */}
      <section className="mx-auto max-w-6xl px-6 pt-16 pb-4">
        <p data-reveal className="text-center text-sm font-medium text-zinc-500">
          Vos clients écrivent où ils veulent, vous répondez au même endroit
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-10 gap-y-4">
          {CHANNELS.map((c, i) => (
            <span
              key={c.label}
              data-reveal
              style={delay(150 + i * 120)}
              className="flex items-center gap-2.5 text-lg font-semibold text-zinc-400 transition-colors hover:text-[#007d88]"
            >
              <Icon name={c.icon} size={22} />
              {c.label}
            </span>
          ))}
        </div>
      </section>

      {/* Une seule messagerie */}
      <section className="mx-auto max-w-6xl px-6 py-24">
        <Feature
          title="Une seule boîte de réception pour toute votre relation client"
          text="Fini les allers-retours entre téléphone, Instagram et e-mails. Chaque conversation arrive au même endroit, avec l'historique du client, ses tags et ce que l'agent lui a déjà répondu."
          points={[
            "L'agent répond en quelques secondes, avec vos vrais produits et vos prix.",
            "Dès qu'un client demande un humain, l'agent s'arrête et vous êtes alerté.",
            "Toute l'équipe voit les mêmes conversations, sans se marcher dessus.",
          ]}
          preview={<ConversationPreview />}
        />
      </section>

      {/* Ce que fait Stark */}
      <section id="fonctionnalites" className="scroll-mt-6 bg-[#f4f8f8] py-24">
        <div className="mx-auto max-w-6xl px-6">
          <div data-reveal className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Tout ce qu&apos;il faut pour répondre, vendre et fidéliser</h2>
            <p className="mt-4 text-lg text-zinc-600">Trois outils qui travaillent ensemble, branchés sur vos canaux.</p>
          </div>
          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {OFFERS.map((o, i) => (
              <div
                key={o.title}
                data-reveal
                style={delay(i * 160)}
                className="group rounded-2xl bg-white p-8 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-zinc-200/70 transition-shadow duration-300 hover:shadow-[0_24px_50px_-24px_rgba(0,70,77,0.35)]"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#007d88] text-white transition-transform duration-300 group-hover:-translate-y-1 group-hover:rotate-[-6deg]">
                  <Icon name={o.icon} size={22} />
                </span>
                <h3 className="mt-6 text-lg font-semibold">{o.title}</h3>
                <p className="mt-2 leading-relaxed text-zinc-600">{o.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Fonctionnement */}
      <section id="fonctionnement" className="scroll-mt-6 px-4 py-24 sm:px-6">
        <div data-reveal="zoom" className="mx-auto max-w-6xl rounded-[2rem] bg-[#0b2326] px-6 py-16 text-white sm:px-12 sm:py-20">
          <div data-reveal style={delay(200)} className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Opérationnel en une après-midi</h2>
            <p className="mt-4 text-lg text-white/70">Pas de projet informatique : l&apos;assistant vous guide du premier canal au premier client servi.</p>
          </div>
          <div className="mt-14 grid gap-10 md:grid-cols-3 md:gap-8">
            {STEPS.map((s, i) => (
              <div key={s.n} data-reveal style={delay(400 + i * 180)} className="border-t border-white/15 pt-6">
                <span className="text-sm font-semibold text-[#74bcc3]">Étape {s.n}</span>
                <h3 className="mt-3 text-xl font-semibold">{s.title}</h3>
                <p className="mt-2 leading-relaxed text-white/70">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Fonctionnalités détaillées */}
      <section className="mx-auto max-w-6xl space-y-28 px-6 pb-24">
        <Feature
          reverse
          title="Des diffusions WhatsApp qui protègent votre numéro"
          text="Prévenez vos clients d'une nouveauté ou d'une promotion sans passer pour un spammeur. Stark envoie à un rythme humain et respecte ceux qui ne veulent plus rien recevoir."
          points={[
            "Envoi au compte-gouttes, uniquement aux heures que vous choisissez.",
            "Plusieurs variantes du même message pour éviter les envois identiques.",
            "Les réponses « STOP » sont prises en compte automatiquement.",
          ]}
          preview={<BroadcastPreview />}
        />
        <Feature
          title="Chaque conversation devient une vente suivie"
          text="L'agent pose les bons tags et fait avancer les opportunités tout seul. Vous savez qui relancer, qui est prêt à acheter et ce que chaque canal vous rapporte."
          points={[
            "Contacts et tags créés automatiquement à partir des conversations.",
            "Opportunités par étape, de la première question à la vente.",
            "Tableau de bord : messages, réponses de l'agent, temps de réponse.",
          ]}
          preview={<PipelinePreview />}
        />
      </section>

      {/* Questions */}
      <section id="faq" className="scroll-mt-6 bg-[#f4f8f8] py-24">
        <div className="mx-auto grid max-w-6xl gap-12 px-6 lg:grid-cols-[1fr_1.6fr]">
          <div data-reveal="left">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Questions fréquentes</h2>
            <p className="mt-4 text-lg text-zinc-600">Ce que les commerçants nous demandent le plus souvent.</p>
          </div>
          <div data-reveal style={delay(200)} className="divide-y divide-zinc-200 rounded-2xl bg-white px-6 ring-1 ring-zinc-200/70">
            {FAQ.map((f) => (
              <details key={f.q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-zinc-900">
                  {f.q}
                  <span className="text-zinc-400 transition group-open:rotate-180">
                    <Icon name="chevronDown" size={18} />
                  </span>
                </summary>
                <p className="mt-3 leading-relaxed text-zinc-600">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Appel à l'action */}
      <section className="px-4 py-24 sm:px-6">
        <div
          data-reveal="zoom"
          className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 rounded-[2rem] bg-[#007d88] px-8 py-14 text-white sm:px-14 lg:flex-row lg:items-center"
        >
          <div className="max-w-2xl">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Prêt à ne plus laisser un message sans réponse ?</h2>
            <p className="mt-3 text-lg text-white/80">Stark Marketing est ouvert sur invitation pendant la phase pilote.</p>
          </div>
          <Link
            href="/login"
            className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-[#00646d] transition hover:bg-[#e6f2f3]"
          >
            Accéder à mon espace
            <span aria-hidden>→</span>
          </Link>
        </div>
      </section>

      <footer className="border-t border-zinc-200">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-10 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <Image src="/brand/logo.png" alt="Stark Marketing" width={105} height={48} className="h-8 w-auto" />
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-zinc-500">
            {NAV.map((n) => (
              <a key={n.href} href={n.href} className="hover:text-zinc-900">
                {n.label}
              </a>
            ))}
            <Link href="/confidentialite" className="hover:text-zinc-900">
              Confidentialité
            </Link>
            <Link href="/login" className="hover:text-zinc-900">
              Connexion
            </Link>
          </nav>
          <p className="text-sm text-zinc-400">© 2026 Stark Marketing</p>
        </div>
      </footer>
    </div>
  );
}

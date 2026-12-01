import type { Metadata } from "next";
import Image from "next/image";

export const metadata: Metadata = { title: "Politique de confidentialité" };

const UPDATED = "1er décembre 2026";

/** Page publique exigée par Google (écran de consentement OAuth) : quelles données, pourquoi, combien de temps. */
export default function PrivacyPage() {
  const contact = process.env.CONTACT_EMAIL;
  return (
    <main className="flex min-h-full justify-center px-4 py-10">
      <article className="w-full max-w-3xl rounded-3xl border border-zinc-200 bg-white/95 p-6 text-sm leading-relaxed text-zinc-700 shadow-xl sm:p-10">
        <Image src="/brand/logo.png" alt="Stark Marketing" width={120} height={56} className="h-10 w-auto" />
        <h1 className="mt-6 text-2xl font-bold text-zinc-900">Politique de confidentialité</h1>
        <p className="mt-1 text-xs text-zinc-400">Dernière mise à jour : {UPDATED}</p>

        <Section title="1. Qui sommes-nous">
          <p>
            Stark Marketing est une application qui permet aux entreprises de répondre à leurs clients sur WhatsApp, Instagram et leur site web à l&apos;aide d&apos;un agent
            d&apos;intelligence artificielle, et de gérer leurs contacts, leurs ventes et leurs rendez-vous.
          </p>
        </Section>

        <Section title="2. Données que nous traitons">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <b>Compte</b> : nom, adresse e-mail et photo de profil lorsque tu te connectes avec Google ; mot de passe chiffré si tu te connectes par e-mail.
            </li>
            <li>
              <b>Conversations</b> : les messages échangés avec tes clients sur les canaux que tu connectes (WhatsApp, Instagram, widget de site web).
            </li>
            <li>
              <b>Contacts et rendez-vous</b> : nom, téléphone, e-mail et créneaux réservés par tes clients.
            </li>
            <li>
              <b>Google Agenda</b> (uniquement si tu le connectes) : tes périodes occupées, pour ne pas proposer un créneau déjà pris, et la création des événements correspondant
              aux rendez-vous pris dans Stark Marketing.
            </li>
          </ul>
        </Section>

        <Section title="3. Utilisation des données Google">
          <p>
            L&apos;utilisation et le transfert vers toute autre application des informations reçues des API Google respectent les{" "}
            <a className="text-blue-600 underline" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
              Règles relatives aux données utilisateur des services API Google
            </a>
            , y compris les exigences d&apos;utilisation limitée (« Limited Use »).
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Les données de Google Agenda servent uniquement à afficher tes disponibilités et à y inscrire tes rendez-vous.</li>
            <li>Elles ne sont jamais vendues, ni utilisées pour de la publicité, ni partagées avec des tiers.</li>
            <li>Elles ne servent pas à entraîner des modèles d&apos;intelligence artificielle.</li>
            <li>Personne ne les lit, sauf avec ton accord explicite, pour des raisons de sécurité ou une obligation légale.</li>
          </ul>
        </Section>

        <Section title="4. Partage">
          <p>
            Les données sont hébergées sur nos serveurs. Pour rédiger les réponses, le contenu des conversations est envoyé à notre fournisseur d&apos;intelligence artificielle,
            qui ne le conserve pas pour son propre usage. Nous n&apos;en partageons rien d&apos;autre, sauf obligation légale.
          </p>
        </Section>

        <Section title="5. Conservation et suppression">
          <p>
            Les données sont conservées tant que ton espace est actif. Tu peux à tout moment déconnecter Google Agenda depuis l&apos;application (les accès sont alors supprimés), ou
            retirer l&apos;accès depuis{" "}
            <a className="text-blue-600 underline" href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">
              ton compte Google
            </a>
            . Sur simple demande, nous supprimons ton compte et toutes les données associées.
          </p>
        </Section>

        <Section title="6. Sécurité">
          <p>Les échanges sont chiffrés (HTTPS), les mots de passe sont stockés chiffrés et l&apos;accès à l&apos;application est réservé aux membres de ton équipe.</p>
        </Section>

        <Section title="7. Tes droits et contact">
          <p>
            Conformément au RGPD, tu peux demander l&apos;accès, la rectification ou la suppression de tes données
            {contact ? (
              <>
                {" "}
                en écrivant à{" "}
                <a className="text-blue-600 underline" href={`mailto:${contact}`}>
                  {contact}
                </a>
              </>
            ) : (
              " en contactant l'équipe Stark Marketing"
            )}
            .
          </p>
        </Section>
      </article>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-2 text-base font-semibold text-zinc-900">{title}</h2>
      {children}
    </section>
  );
}

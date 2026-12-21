import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion — Stark Marketing" };

/**
 * Connexion en écran partagé, dans le style de la page d'accueil (le template Cloudly n'a pas de page de connexion) :
 * le formulaire à gauche, le bandeau sarcelle et un aperçu du produit à droite. Couleurs en dur : toujours en clair.
 */
export default function LoginPage() {
  return (
    <main className="fixed inset-0 z-50 grid grid-cols-1 overflow-y-auto bg-white text-zinc-900 lg:grid-cols-[1fr_1.05fr]">
      {/* Formulaire */}
      <section className="flex min-h-full flex-col px-6 py-8 sm:px-12 lg:px-16 xl:px-24">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="Retour à l'accueil">
            <Image src="/brand/logo.png" alt="Stark Marketing" width={105} height={48} priority className="h-10 w-auto" />
          </Link>
          <Link href="/" className="text-sm font-medium text-zinc-500 transition hover:text-zinc-900">
            ← Retour à l&apos;accueil
          </Link>
        </div>
        <div className="mx-auto flex w-full max-w-[26rem] flex-1 items-center py-12">
          <div className="w-full">
            <Suspense fallback={<div className="h-[30rem]" />}>
              <LoginForm />
            </Suspense>
          </div>
        </div>
        <p className="text-xs text-zinc-400">© 2026 Stark Marketing · <Link href="/confidentialite" className="hover:text-zinc-600">Confidentialité</Link></p>
      </section>

      {/* Bandeau sarcelle */}
      <aside className="relative hidden overflow-hidden bg-[#007d88] lg:m-3 lg:flex lg:flex-col lg:rounded-[2rem]">
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage: "linear-gradient(rgba(255,255,255,.7) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.7) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
            maskImage: "radial-gradient(ellipse at 50% 0%, black 30%, transparent 80%)",
          }}
        />
        <div className="relative px-12 pt-16 xl:px-16 xl:pt-20">
          <h2 className="max-w-md text-4xl leading-tight font-bold tracking-tight text-white">Vos clients vous attendent.</h2>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-white/80">
            Retrouvez vos conversations WhatsApp, Instagram et site web, vos diffusions et vos opportunités au même endroit.
          </p>
        </div>
        {/* Aperçu du tableau de bord, qui déborde à droite et en bas */}
        <div className="relative mt-12 flex-1 pl-12 xl:pl-16">
          <div className="absolute top-0 left-12 w-[150%] overflow-hidden rounded-tl-2xl border border-white/20 bg-white shadow-[0_40px_100px_-40px_rgba(0,30,35,0.7)] xl:left-16">
            <Image src="/landing/tableau-de-bord.png" alt="" width={1917} height={863} className="h-auto w-full" />
          </div>
        </div>
      </aside>
    </main>
  );
}

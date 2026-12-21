import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion — Stark Marketing" };

// Page de connexion seule : la présentation du produit est sur l'accueil (starkhub.tech).
export default function LoginPage() {
  return (
    <main className="fixed inset-0 z-50 overflow-y-auto bg-[#f4f8f8]">
      <div className="mx-auto flex min-h-full max-w-md flex-col px-6 py-8">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="Retour à l'accueil">
            <Image src="/brand/logo.png" alt="Stark Marketing" width={105} height={48} priority className="h-10 w-auto" />
          </Link>
          <Link href="/" className="text-sm font-medium text-zinc-500 hover:text-zinc-900">
            ← Accueil
          </Link>
        </div>
        <div className="flex flex-1 items-center py-10">
          <div className="w-full">
            <Suspense fallback={<div className="h-[34rem] rounded-3xl border border-zinc-200 bg-white" />}>
              <LoginForm />
            </Suspense>
          </div>
        </div>
        <p className="text-center text-xs text-zinc-400">© 2026 Stark Marketing</p>
      </div>
    </main>
  );
}

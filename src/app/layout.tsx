import type { Metadata } from "next";
import { Suspense } from "react";
import { DM_Sans, Geist_Mono } from "next/font/google";
import { AiPauseBanner } from "./ai-pause-banner";
import { OnboardingAutoOpen } from "./onboarding-auto-open";
import { Sidebar } from "./sidebar";
import { THEME_INIT_SCRIPT } from "./theme";
import { TopBar } from "./top-bar";
import "./globals.css";

// Police du design Jampack.
const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Stark Marketing",
  description: "Agent IA connecté à WhatsApp",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // data-theme (clair/sombre) est posé par le script avant l'affichage : le serveur ne le connaît pas.
    <html lang="fr" className={`${dmSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex h-dvh overflow-hidden text-zinc-800">
        {/* Le menu lit l'adresse de la page : il s'affiche dans un bloc Suspense. */}
        <Suspense fallback={<nav className="w-[270px] shrink-0 border-r border-zinc-200 bg-white" />}>
          <Sidebar />
        </Suspense>
        <div className="relative flex min-w-0 flex-1 flex-col overflow-y-auto">
          <Suspense fallback={null}>
            <TopBar />
          </Suspense>
          <Suspense fallback={null}>
            <AiPauseBanner />
          </Suspense>
          {children}
        </div>
        {/* Première connexion d'un espace sans agent : ouvre l'assistant de configuration. */}
        <Suspense fallback={null}>
          <OnboardingAutoOpen />
        </Suspense>
      </body>
    </html>
  );
}

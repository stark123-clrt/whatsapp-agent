import type { Metadata } from "next";
import { Suspense } from "react";
import { isSignedIn } from "@/lib/signed-in";
import { Landing } from "./_landing/landing";
import { Inbox } from "./inbox";

export const metadata: Metadata = {
  title: "Stark Marketing — Répondez à tous vos clients WhatsApp et Instagram",
  description:
    "Une seule messagerie pour WhatsApp, Instagram et le chat de votre site. Un agent formé sur votre entreprise répond en quelques secondes, vous reprenez la main quand vous voulez.",
};

// Connecté : la messagerie. Visiteur : la page de présentation (starkhub.tech).
export default function Home() {
  return (
    <Suspense fallback={null}>
      <HomeFor />
    </Suspense>
  );
}

async function HomeFor() {
  return (await isSignedIn()) ? <Inbox /> : <Landing />;
}

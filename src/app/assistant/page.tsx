import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { getOnboarding } from "@/lib/onboarding";
import { Wizard } from "./wizard";

export const metadata: Metadata = { title: "Assistant de configuration" };

// L'état de l'assistant est lu à chaque visite : pas d'étape vide avant la reprise.
export default function AssistantPage() {
  return (
    <Suspense fallback={<div className="fixed inset-0 z-50 bg-[var(--page-bg)]" />}>
      <Assistant />
    </Suspense>
  );
}

async function Assistant() {
  await connection();
  return <Wizard initial={getOnboarding()} />;
}

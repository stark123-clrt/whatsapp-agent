import type { Metadata } from "next";
import { Suspense } from "react";
import { RunsClient } from "./runs-client";

export const metadata: Metadata = { title: "Historique des exécutions" };

async function Runs({ params }: { params: PageProps<"/automatisations/[id]/historique">["params"] }) {
  const { id } = await params;
  return <RunsClient id={Number(id)} />;
}

export default function RunsPage({ params }: PageProps<"/automatisations/[id]/historique">) {
  return (
    <Suspense>
      <Runs params={params} />
    </Suspense>
  );
}

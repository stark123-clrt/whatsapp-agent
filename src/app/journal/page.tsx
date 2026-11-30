import type { Metadata } from "next";
import { Suspense } from "react";
import { JournalClient } from "./journal-client";

export const metadata: Metadata = { title: "Journal des erreurs" };

export default function JournalPage() {
  return (
    <Suspense>
      <JournalClient />
    </Suspense>
  );
}

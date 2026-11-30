import type { Metadata } from "next";
import { Suspense } from "react";
import { SummariesClient } from "./summaries-client";

export const metadata: Metadata = { title: "Résumés quotidiens" };

async function Summaries({ searchParams }: { searchParams: PageProps<"/resumes">["searchParams"] }) {
  const d = (await searchParams).day;
  const day = typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
  return <SummariesClient initialDay={day} />;
}

export default function SummariesPage({ searchParams }: PageProps<"/resumes">) {
  return (
    <Suspense>
      <Summaries searchParams={searchParams} />
    </Suspense>
  );
}

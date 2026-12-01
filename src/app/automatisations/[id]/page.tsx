import type { Metadata } from "next";
import { Suspense } from "react";
import { EditorClient } from "./editor-client";

export const metadata: Metadata = { title: "Automatisation" };

async function Editor({ params }: { params: PageProps<"/automatisations/[id]">["params"] }) {
  const { id } = await params;
  return <EditorClient id={Number(id)} />;
}

export default function EditorPage({ params }: PageProps<"/automatisations/[id]">) {
  return (
    <Suspense>
      <Editor params={params} />
    </Suspense>
  );
}

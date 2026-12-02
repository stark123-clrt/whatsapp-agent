import type { Metadata } from "next";
import { MediaLibraryClient } from "./media-client";

export const metadata: Metadata = { title: "Médiathèque" };

export default function MediaLibraryPage() {
  return <MediaLibraryClient />;
}

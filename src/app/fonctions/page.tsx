import type { Metadata } from "next";
import { FunctionsClient } from "./functions-client";

export const metadata: Metadata = { title: "Fonctions personnalisées" };

export default function FunctionsPage() {
  return <FunctionsClient />;
}

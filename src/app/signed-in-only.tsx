import { isSignedIn } from "@/lib/signed-in";

/** Affiche son contenu seulement pour un compte connecté (menu, barre du haut, assistant). À placer dans un <Suspense>. */
export async function SignedInOnly({ children }: { children: React.ReactNode }) {
  return (await isSignedIn()) ? children : null;
}

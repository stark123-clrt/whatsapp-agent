/**
 * Page où revenir après la connexion (?next=…) : uniquement un chemin de NOTRE site.
 * Refuse « //autre-site », « /\autre-site » (les navigateurs lisent \ comme /), les adresses complètes
 * et les caractères de contrôle : sinon un lien piégé renverrait vers un faux site juste après la connexion.
 */
export function safeNextPath(next: string | null | undefined): string {
  const n = next ?? "";
  if (!n.startsWith("/") || n.startsWith("//") || n.includes("\\") || /[\u0000-\u001f\u007f]/.test(n)) return "/";
  try {
    const u = new URL(n, "https://exemple.invalid");
    return u.origin === "https://exemple.invalid" ? `${u.pathname}${u.search}${u.hash}` : "/";
  } catch {
    return "/";
  }
}

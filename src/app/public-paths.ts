/** Pages publiques (chat des visiteurs, réservation, connexion…) : sans menu ni barre d'administration. */
export const isPublicPath = (pathname: string) =>
  pathname.startsWith("/w/") || pathname.startsWith("/r/") || pathname === "/confidentialite" || pathname.startsWith("/invitation/") || pathname === "/login";

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Baileys garde une connexion WebSocket ouverte : on le charge tel quel avec
  // Node.js au lieu de le passer dans le bundler.
  serverExternalPackages: ["baileys", "pino", "qrcode", "puppeteer-core"],
  // Serveur autonome pour Docker / Coolify (dossier .next/standalone).
  output: "standalone",
  // Ne jamais embarquer les données, la session WhatsApp ni les secrets dans le serveur construit.
  outputFileTracingExcludes: {
    "*": ["data/**", ".wa-auth/**", ".env*", ".git/**", "**/*.db", "**/*.db-*"],
  },
  // Ne pas annoncer « Next.js » dans les réponses (aide un attaquant à cibler les failles connues).
  poweredByHeader: false,
  async headers() {
    const common = [
      // HTTPS obligatoire pendant 1 an, sous-domaines compris (le site n'est jamais servi en clair).
      { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), geolocation=(), payment=()" },
    ];
    return [
      { source: "/(.*)", headers: common },
      // Anti-clickjacking : l'appli et la connexion ne s'affichent pas dans un cadre d'un autre site.
      // Exceptions : le chat du widget (/w/…) et la page de réservation (/r/…), faits pour être intégrés aux sites des clients.
      {
        source: "/((?!w/|r/).*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

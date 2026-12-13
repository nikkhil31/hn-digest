import type { NextConfig } from "next";

// Set REDIRECT_OLD_HOST=1 (Vercel Production env, then redeploy) only once https://hndigest.app serves the site.
// Redirects are fixed at build time, and a 308 is cached by browsers, so turning it on before DNS works would strand readers.
const redirectOldHost = process.env.REDIRECT_OLD_HOST === "1";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async redirects() {
    if (!redirectOldHost) return [];
    // The old vercel.app address sends readers to the real domain.
    // /api stays put so the scheduled refresh keeps working on either address.
    return [
      {
        source: "/:path((?!api(?:/|$)).*)",
        has: [{ type: "host", value: "hn-digest-pi\\.vercel\\.app" }],
        destination: "https://hndigest.app/:path",
        permanent: true,
      },
    ];
  },
};
export default nextConfig;

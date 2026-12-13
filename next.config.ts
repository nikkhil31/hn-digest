import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async redirects() {
    // The old vercel.app address sends readers to the real domain.
    // /api stays put so the scheduled refresh keeps working on either address.
    return [
      {
        source: "/:path((?!api(?:/|$)).*)",
        has: [{ type: "host", value: "hn-digest-pi.vercel.app" }],
        destination: "https://hndigest.app/:path",
        permanent: true,
      },
    ];
  },
};
export default nextConfig;

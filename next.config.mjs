/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: { serverComponentsExternalPackages: ["pdf-parse"] },
  async rewrites() {
    // Serve the static client (public/index.html) at the site root.
    return { beforeFiles: [{ source: "/", destination: "/index.html" }] };
  },
  async headers() {
    // Privacy: no referrers leak a user's map position to tile servers or other sites.
    return [{ source: "/(.*)", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] }];
  },
};
export default nextConfig;

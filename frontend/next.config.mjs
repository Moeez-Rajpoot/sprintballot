// Next.js settings. No external fonts or CDNs are used, so the build needs no network.
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Lets a second build (for example mock mode) use its own output folder.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;

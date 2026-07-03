/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The shared domain package ships ESM; let Next transpile it from the workspace.
  transpilePackages: ['@gloam/domain'],
  // ESLint is wired at the repo root (M6). Don't block production builds on it.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;

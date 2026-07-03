/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The shared domain package ships ESM; let Next transpile it from the workspace.
  transpilePackages: ['@gloam/domain'],
  // Chain packages stay server-side (dev-holder routes) and are required at
  // runtime instead of bundled — the compact runtime carries WASM/native bits.
  serverExternalPackages: [
    '@gloam/contract',
    '@midnight-ntwrk/compact-runtime',
    '@midnight-ntwrk/onchain-runtime-v3',
    '@midnight-ntwrk/midnight-js-indexer-public-data-provider',
    '@midnight-ntwrk/midnight-js-network-id',
  ],
  // ESLint is wired at the repo root (M6). Don't block production builds on it.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;

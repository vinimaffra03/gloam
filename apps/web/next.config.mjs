import { fileURLToPath } from 'node:url';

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
  // Lace mode: the Midnight onchain runtime ships as ESM-integrated WASM
  // (wasm-bindgen). Enable webpack's native async WASM support for the client
  // bundle; the chain module is only ever loaded client-side (dynamic import).
  webpack: (config, { isServer }) => {
    config.experiments = { ...config.experiments, asyncWebAssembly: true, layers: true };
    if (!isServer) {
      config.output.environment = { ...config.output.environment, asyncFunction: true };
      // isomorphic-ws's browser ESM build lacks the named WebSocket export the
      // Midnight indexer provider imports; alias it to a tiny native shim.
      config.resolve.alias = {
        ...config.resolve.alias,
        'isomorphic-ws': fileURLToPath(new URL('./src/lib/lace/isomorphic-ws-shim.js', import.meta.url)),
      };
    }
    return config;
  },
};

export default nextConfig;

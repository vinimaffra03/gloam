'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { CredentialBackend } from './backend';
import { MockCredentialBackend } from './mockBackend';
import { MidnightCredentialBackend } from './midnightBackend';
import { LaceCredentialBackend } from './laceBackend';

const CredentialBackendContext = createContext<CredentialBackend | null>(null);

interface ProviderProps {
  /** Explicit /demo-only override; otherwise chosen by NEXT_PUBLIC_GLOAM_MODE. */
  backend?: CredentialBackend;
  children: ReactNode;
}

// 'lace' → browser proofs via Lace wallet; 'localnet' → dev-holder routes;
// anything else → seeded mock.
function backendFromEnv(): CredentialBackend {
  if (process.env.NEXT_PUBLIC_GLOAM_MODE === 'lace') {
    return new LaceCredentialBackend();
  }
  if (process.env.NEXT_PUBLIC_GLOAM_MODE === 'localnet') {
    return new MidnightCredentialBackend();
  }
  const mock = new MockCredentialBackend();
  mock.seedDemoData();
  return mock;
}

export function CredentialBackendProvider({ backend, children }: ProviderProps) {
  const value = useMemo<CredentialBackend>(() => backend ?? backendFromEnv(), [backend]);

  return (
    <CredentialBackendContext.Provider value={value}>{children}</CredentialBackendContext.Provider>
  );
}

export function useCredentialBackend(): CredentialBackend {
  const ctx = useContext(CredentialBackendContext);
  if (!ctx) {
    throw new Error('useCredentialBackend must be used within a <CredentialBackendProvider>.');
  }
  return ctx;
}

/**
 * Escape hatch for demo-only helpers that live on MockCredentialBackend but are
 * not part of the CredentialBackend contract. Returns null for real backends,
 * so screens must degrade gracefully to manual entry.
 */
export function useMockCredentialBackend(): MockCredentialBackend | null {
  const backend = useCredentialBackend();
  return backend instanceof MockCredentialBackend ? backend : null;
}

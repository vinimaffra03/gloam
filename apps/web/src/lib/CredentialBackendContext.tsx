'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { CredentialBackend } from './backend';
import { MockCredentialBackend } from './mockBackend';

const CredentialBackendContext = createContext<CredentialBackend | null>(null);

interface ProviderProps {
  /**
   * The backend to expose. Omit for the seeded mock (Fase 2). At Fase 3 pass a
   * real Midnight-backed implementation here — no screen changes required.
   */
  backend?: CredentialBackend;
  children: ReactNode;
}

export function CredentialBackendProvider({ backend, children }: ProviderProps) {
  const value = useMemo<CredentialBackend>(() => {
    if (backend) return backend;
    const mock = new MockCredentialBackend();
    mock.seedDemoData();
    return mock;
  }, [backend]);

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

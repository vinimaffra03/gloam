import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LaceCredentialBackend } from './laceBackend';
import { NoAttestationError } from '@gloam/domain';

describe('LaceCredentialBackend guardrails', () => {
  beforeEach(() => {
    const storage = {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
      removeItem: vi.fn(),
      clear: vi.fn(),
    };
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', { localStorage: storage });
  });

  it('reports missing contract configuration before opening Lace', async () => {
    const backend = new LaceCredentialBackend();
    await expect(backend.getProvenThreshold('00'.repeat(32))).rejects.toThrow(
      'NEXT_PUBLIC_MIDNIGHT_CONTRACT_ADDRESS',
    );
  });

  it('rejects proof attempts without a browser-stored attestation', async () => {
    const backend = new LaceCredentialBackend();
    await expect(backend.proveAtLeast('Ana Souza', 4321, 6000n)).rejects.toBeInstanceOf(NoAttestationError);
  });

  it('accepts progress listeners without forcing chain setup', () => {
    const backend = new LaceCredentialBackend();
    const listener = vi.fn();
    expect(() => backend.setFlowListener(listener)).not.toThrow();
  });
});

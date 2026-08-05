import { describe, expect, it, vi } from 'vitest';
import {
  assertProofSessionActive,
  requestBalancedTransaction,
  submitWalletTransaction,
} from './walletSession';

describe('wallet proof cancellation boundary', () => {
  it('does not submit when wallet approval resolves after cancellation', async () => {
    const controller = new AbortController();
    let approve: ((value: { tx: string }) => void) | undefined;
    const api = {
      balanceUnsealedTransaction: vi.fn(() => new Promise<{ tx: string }>((resolve) => { approve = resolve; })),
      submitTransaction: vi.fn(async () => undefined),
    };
    const active = () => assertProofSessionActive(controller.signal, false);
    const flow = async () => {
      const balanced = await requestBalancedTransaction(api, 'unsealed', active);
      await submitWalletTransaction(api, balanced, active);
    };

    const pending = flow();
    controller.abort();
    approve?.({ tx: 'balanced' });

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(api.submitTransaction).not.toHaveBeenCalled();
  });

  it('rejects a disposed session even without an AbortSignal', () => {
    expect(() => assertProofSessionActive(undefined, true)).toThrow('already been cleared');
  });
});

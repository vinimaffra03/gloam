interface WalletTransactionApi {
  balanceUnsealedTransaction(transaction: string, options: object): Promise<{ tx: string }>;
  submitTransaction(transaction: string): Promise<unknown>;
}

export function assertProofSessionActive(signal: AbortSignal | undefined, disposed: boolean): void {
  if (disposed) throw new Error('The private proof session has already been cleared.');
  signal?.throwIfAborted();
}

export async function requestBalancedTransaction(
  api: WalletTransactionApi,
  transaction: string,
  assertActive: () => void,
): Promise<string> {
  assertActive();
  const result = await api.balanceUnsealedTransaction(transaction, {});
  assertActive();
  return result.tx;
}

export async function submitWalletTransaction(
  api: WalletTransactionApi,
  transaction: string,
  assertActive: () => void,
): Promise<void> {
  assertActive();
  await api.submitTransaction(transaction);
  assertActive();
}

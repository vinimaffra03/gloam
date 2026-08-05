import type { HolderProofMode } from './contracts';

export function resolveProductProofMode(
  configured: string | undefined,
  nodeEnvironment: string | undefined,
): HolderProofMode {
  if (configured === 'wallet') return 'wallet';
  if (configured === 'localnet' && nodeEnvironment === 'development') return 'localnet';
  return 'disabled';
}

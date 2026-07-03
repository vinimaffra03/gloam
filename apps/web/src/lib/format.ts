/** Format a bigint as BRL-style currency (demo units). */
export function formatAmount(value: bigint): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(Number(value));
}

/** Parse a user-entered amount into a positive bigint, or null if invalid. */
export function parseAmount(raw: string): bigint | null {
  const trimmed = raw.trim().replace(/[.\s]/g, '');
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  try {
    return BigInt(trimmed);
  } catch {
    return null;
  }
}

/** Parse a PIN into a number (1–6 digits), or null if invalid. */
export function parsePin(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d{1,6}$/.test(trimmed)) return null;
  return Number(trimmed);
}

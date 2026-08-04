/** Format a whole-BRL demo UI value as currency. */
export function formatAmount(value: bigint): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(value);
}

/** Parse a user-entered whole-BRL amount into a positive bigint. */
export function parseAmount(raw: string): bigint | null {
  const trimmed = raw.trim().replace(/[.\s]/g, '');
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  try {
    return BigInt(trimmed);
  } catch {
    return null;
  }
}

export function formatValidUntil(unixSeconds: bigint): string {
  const milliseconds = unixSeconds * 1000n;
  const maxDateMilliseconds = 8_640_000_000_000_000n;

  if (milliseconds < 0n || milliseconds > maxDateMilliseconds) {
    return `${unixSeconds} Unix seconds`;
  }

  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(Number(milliseconds));
}

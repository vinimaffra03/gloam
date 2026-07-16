import type { VerificationStatus } from '@gloam/domain';

export function formatProtocolDate(unixSeconds: string): string {
  if (!/^\d+$/.test(unixSeconds)) return 'Unavailable';
  const milliseconds = BigInt(unixSeconds) * 1000n;
  if (milliseconds > BigInt(Number.MAX_SAFE_INTEGER)) return 'Unavailable';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(Number(milliseconds)));
}

export function formatCreatedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unavailable';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function statusLabel(status: VerificationStatus): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

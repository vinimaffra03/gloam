import type { VerificationStatus } from '@gloam/domain';

export function formatProtocolDate(unixSeconds: string): string {
  if (!/^\d+$/.test(unixSeconds)) return 'Unavailable';
  const milliseconds = BigInt(unixSeconds) * 1000n;
  const maxDateMilliseconds = 8_640_000_000_000_000n;
  if (milliseconds > maxDateMilliseconds) return 'Unavailable';
  const date = new Date(Number(milliseconds));
  if (Number.isNaN(date.getTime())) return 'Unavailable';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date);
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

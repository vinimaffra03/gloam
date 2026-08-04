import type { VerificationStatus } from '@gloam/domain';
import { statusLabel } from './format';

export function StatusBadge({ status }: { status: VerificationStatus }) {
  return <span className={`portal-status portal-status-${status}`}>{statusLabel(status)}</span>;
}

'use client';

import { CredentialBackendProvider } from '@/lib/CredentialBackendContext';
import { AppShell } from '@/features/AppShell';

export default function DemoPage() {
  return (
    <CredentialBackendProvider>
      <AppShell />
    </CredentialBackendProvider>
  );
}

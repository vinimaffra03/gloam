import './globals.css';
import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { HOLDER_TOKEN_BOOTSTRAP_SCRIPT } from '@/lib/holder/holderToken';

export const metadata: Metadata = {
  title: 'Gloam - private proof-of-income',
  description: 'Private proof-of-income for rental eligibility, built on Midnight.',
  icons: {
    icon: '/favicon.svg',
  },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en">
      <body>
        <script
          id="gloam-holder-token-bootstrap"
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: HOLDER_TOKEN_BOOTSTRAP_SCRIPT }}
        />
        {children}
      </body>
    </html>
  );
}

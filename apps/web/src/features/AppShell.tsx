'use client';

import { useState } from 'react';
import { useCredentialBackend } from '@/lib/CredentialBackendContext';
import { IssuerScreen } from './issuer/IssuerScreen';
import { HolderScreen } from './holder/HolderScreen';
import { VerifierScreen } from './verifier/VerifierScreen';

type Tab = 'issuer' | 'holder' | 'verifier';

export function AppShell() {
  const backend = useCredentialBackend();
  const [tab, setTab] = useState<Tab>('issuer');
  const onChain = backend.modeLabel.includes('on-chain');

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">◐ Gloam</div>
        <span className={onChain ? 'demo-badge live' : 'demo-badge'}>{backend.modeLabel}</span>
      </header>
      <p className="tagline">Prove um fato — revelando só o fato. Credenciais privadas no Midnight.</p>

      <nav className="tabs">
        <button className={tab === 'issuer' ? 'tab active' : 'tab'} onClick={() => setTab('issuer')}>
          01 · Emissor
        </button>
        <button className={tab === 'holder' ? 'tab active' : 'tab'} onClick={() => setTab('holder')}>
          02 · Titular
        </button>
        <button className={tab === 'verifier' ? 'tab active' : 'tab'} onClick={() => setTab('verifier')}>
          03 · Verificador
        </button>
      </nav>

      {tab === 'issuer' && <IssuerScreen />}
      {tab === 'holder' && <HolderScreen />}
      {tab === 'verifier' && <VerifierScreen />}
    </div>
  );
}

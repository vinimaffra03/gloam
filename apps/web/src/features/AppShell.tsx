'use client';

import { useState } from 'react';
import { IssuerScreen } from './issuer/IssuerScreen';
import { HolderScreen } from './holder/HolderScreen';
import { VerifierScreen } from './verifier/VerifierScreen';

type Tab = 'issuer' | 'holder' | 'verifier';

export function AppShell() {
  const [tab, setTab] = useState<Tab>('issuer');

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">◐ Gloam</div>
        <span className="demo-badge">demo · mock</span>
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

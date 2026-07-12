'use client';

import { useState, type KeyboardEvent } from 'react';
import { useCredentialBackend } from '@/lib/CredentialBackendContext';
import { IssuerScreen } from './issuer/IssuerScreen';
import { HolderScreen } from './holder/HolderScreen';
import { VerifierScreen } from './verifier/VerifierScreen';

type Tab = 'issuer' | 'holder' | 'verifier';

export function AppShell() {
  const backend = useCredentialBackend();
  const [tab, setTab] = useState<Tab>('issuer');
  const [lastHolderKey, setLastHolderKey] = useState<string | undefined>(undefined);
  const onChain = backend.modeLabel.includes('on-chain');
  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'issuer', label: '01 Issuer' },
    { id: 'holder', label: '02 Holder' },
    { id: 'verifier', label: '03 Verifier' },
  ];

  function focusTab(next: Tab) {
    setTab(next);
    requestAnimationFrame(() => document.getElementById(`tab-${next}`)?.focus());
  }

  function onTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, current: Tab) {
    const index = tabs.findIndex((item) => item.id === current);
    const last = tabs.length - 1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      focusTab(tabs[index === last ? 0 : index + 1]?.id ?? 'issuer');
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      focusTab(tabs[index === 0 ? last : index - 1]?.id ?? 'issuer');
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusTab(tabs[0]?.id ?? 'issuer');
    } else if (e.key === 'End') {
      e.preventDefault();
      focusTab(tabs[last]?.id ?? 'verifier');
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">Gloam</div>
        <span className={onChain ? 'demo-badge live' : 'demo-badge'}>{backend.modeLabel}</span>
      </header>
      <p className="tagline">Private proof-of-income for rental eligibility. Prove the threshold, not the document.</p>

      <nav className="tabs" role="tablist" aria-label="Demo steps">
        {tabs.map((item) => (
          <button
            key={item.id}
            id={`tab-${item.id}`}
            className={tab === item.id ? 'tab active' : 'tab'}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            aria-controls={`panel-${item.id}`}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => setTab(item.id)}
            onKeyDown={(e) => onTabKeyDown(e, item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div id="panel-issuer" role="tabpanel" aria-labelledby="tab-issuer" hidden={tab !== 'issuer'}>
        <IssuerScreen />
      </div>
      <div id="panel-holder" role="tabpanel" aria-labelledby="tab-holder" hidden={tab !== 'holder'}>
        <HolderScreen onProofGenerated={setLastHolderKey} />
      </div>
      <div id="panel-verifier" role="tabpanel" aria-labelledby="tab-verifier" hidden={tab !== 'verifier'}>
        <VerifierScreen {...(lastHolderKey ? { lastHolderKey } : {})} />
      </div>
    </div>
  );
}

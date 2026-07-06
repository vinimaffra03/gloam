const GITHUB = 'https://github.com/vinimaffra03/gloam';

export default function Landing() {
  return (
    <div className="lp">
      <nav className="lp-nav">
        <div className="brand">◐ Gloam</div>
        <div className="lp-nav-links">
          <a href={GITHUB} target="_blank" rel="noreferrer">GitHub</a>
          <a className="lp-cta-sm" href="/demo">Try the demo</a>
        </div>
      </nav>

      <header className="lp-hero">
        <div className="lp-tag">Selective-disclosure credentials · built on Midnight</div>
        <h1>
          Private credentials,<br />
          <span className="accent">provable on demand.</span>
        </h1>
        <p className="lp-sub">
          Prove a fact about yourself — “income ≥ X”, “employed”, “over 18” — revealing only the
          fact, never the document behind it.
        </p>
        <div className="lp-hero-cta">
          <a className="lp-cta" href="/demo">Try the live demo →</a>
          <a className="lp-cta-ghost" href={GITHUB} target="_blank" rel="noreferrer">View source</a>
        </div>
        <p className="lp-litmus">
          Remove the privacy and there is no product — you would just be handing over the document.
          Gloam only exists because of Midnight’s programmable selective disclosure.
        </p>
      </header>

      <section className="lp-section">
        <h2>How it works</h2>
        <div className="lp-steps">
          <div className="lp-step">
            <span className="n">01</span>
            <b>Issuer attests</b>
            <p>An employer or institution signs a private fact (e.g. your income). The value stays private.</p>
          </div>
          <div className="lp-step">
            <span className="n">02</span>
            <b>Holder proves</b>
            <p>You generate a zero-knowledge proof that <i>value ≥ threshold</i> — revealing only the threshold.</p>
          </div>
          <div className="lp-step">
            <span className="n">03</span>
            <b>Verifier checks</b>
            <p>A bank or landlord reads the result on-chain. They never learn the value, or who the issuer was.</p>
          </div>
        </div>
      </section>

      <section className="lp-section">
        <h2>Why Midnight</h2>
        <div className="lp-why">
          <div className="lp-why-row">
            <b>vs. public chains</b>
            <span>Values are exposed on-chain — unusable for salary or identity data.</span>
          </div>
          <div className="lp-why-row">
            <b>vs. Zcash</b>
            <span>Hides amounts, but has no programmable disclosure or contracts — it can’t prove “≥ X”.</span>
          </div>
          <div className="lp-why-row">
            <b>vs. web2 credentials</b>
            <span>The document carries the value and the verifier must phone the issuer. Here, verification is on-chain and reveals only the predicate.</span>
          </div>
        </div>
      </section>

      <section className="lp-section">
        <h2>What’s real today</h2>
        <div className="lp-status">
          <div className="lp-stat">
            <b>Compact contract</b>
            <span>Compiles on the Midnight toolchain; 28 tests green across the workspace.</span>
          </div>
          <div className="lp-stat">
            <b>Real ZK proofs</b>
            <span>End-to-end income proof on a local Midnight network — the private value never touches the ledger.</span>
          </div>
          <div className="lp-stat">
            <b>Browser flow</b>
            <span>Issuer → Holder → Verifier in the browser via the Lace wallet connector.</span>
          </div>
        </div>
        <p className="lp-note">
          First credential: <b>proof of income</b> for rentals and loans — one of Midnight’s own{' '}
          <a href="https://midnight.network/request-for-start-ups" target="_blank" rel="noreferrer">
            Request-for-Startups
          </a>{' '}
          ideas. The same primitive extends to employment, age, tenure, accreditation and compliance.
        </p>
      </section>

      <section className="lp-final">
        <h2>See it prove — without revealing.</h2>
        <a className="lp-cta" href="/demo">Open the demo →</a>
      </section>

      <footer className="lp-footer">
        <span>◐ Gloam · selective-disclosure credentials on Midnight</span>
        <a href={GITHUB} target="_blank" rel="noreferrer">github.com/vinimaffra03/gloam</a>
      </footer>
    </div>
  );
}

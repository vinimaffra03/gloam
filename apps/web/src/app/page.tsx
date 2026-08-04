const GITHUB = 'https://github.com/vinimaffra03/gloam';

type IconName = 'bank' | 'lock' | 'user' | 'building' | 'shield' | 'check' | 'nodes' | 'code' | 'terminal' | 'book' | 'clipboard';

function Icon({ name }: { name: IconName }) {
  return (
    <svg className="lp-icon" viewBox="0 0 24 24" aria-hidden="true">
      {name === 'bank' && (
        <>
          <path d="M4 10h16" />
          <path d="M6 10v7M10 10v7M14 10v7M18 10v7" />
          <path d="M3 18h18" />
          <path d="M5 8l7-4 7 4" />
        </>
      )}
      {name === 'lock' && (
        <>
          <rect x="7" y="10" width="10" height="8" rx="1.5" />
          <path d="M9 10V8a3 3 0 0 1 6 0v2" />
          <path d="M12 13v2" />
        </>
      )}
      {name === 'user' && (
        <>
          <circle cx="12" cy="8" r="3" />
          <path d="M6.5 19a5.5 5.5 0 0 1 11 0" />
        </>
      )}
      {name === 'building' && (
        <>
          <rect x="6" y="4" width="10" height="16" rx="1.5" />
          <path d="M10 20v-4h3v4" />
          <path d="M9 8h1M13 8h1M9 12h1M13 12h1" />
          <path d="M16 10h3v10" />
        </>
      )}
      {name === 'shield' && (
        <>
          <path d="M12 21s7-3.5 7-10V5l-7-3-7 3v6c0 6.5 7 10 7 10Z" />
          <path d="m9.5 12 1.7 1.7 3.8-4" />
        </>
      )}
      {name === 'check' && <path d="m5 12 4 4 10-10" />}
      {name === 'nodes' && (
        <>
          <circle cx="6" cy="7" r="2" />
          <circle cx="18" cy="7" r="2" />
          <circle cx="6" cy="17" r="2" />
          <circle cx="18" cy="17" r="2" />
          <path d="M8 7h8M8 17h8M6 9v6M18 9v6" />
        </>
      )}
      {name === 'code' && (
        <>
          <path d="m9 7-4 5 4 5" />
          <path d="m15 7 4 5-4 5" />
          <path d="m13 5-2 14" />
        </>
      )}
      {name === 'terminal' && (
        <>
          <rect x="4" y="5" width="16" height="14" rx="2" />
          <path d="m8 10 3 2-3 2" />
          <path d="M13 15h4" />
        </>
      )}
      {name === 'book' && (
        <>
          <path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v16H7.5A2.5 2.5 0 0 0 5 21V5.5Z" />
          <path d="M5 5.5A2.5 2.5 0 0 1 7.5 8H19" />
        </>
      )}
      {name === 'clipboard' && (
        <>
          <rect x="6" y="5" width="12" height="16" rx="2" />
          <path d="M9 5a3 3 0 0 1 6 0" />
          <path d="M9 11h6M9 15h6" />
        </>
      )}
    </svg>
  );
}

export default function Landing() {
  return (
    <main className="lp">
      <nav className="lp-nav">
        <a className="lp-brand" href="/" aria-label="Gloam home">Gloam</a>
        <div className="lp-nav-links">
          <a href={GITHUB} target="_blank" rel="noreferrer">GitHub</a>
          <a href="/demo">Demo</a>
        </div>
      </nav>

      <section className="lp-hero">
        <div className="lp-hero-copy">
          <h1>Private proof-of-income for rental eligibility</h1>
          <p>
            Renters prove they meet an income requirement without sharing payslips,
            bank statements, or salary history.
          </p>
          <div className="lp-hero-cta">
            <a className="lp-primary" href="/demo">
              <span>Run the demo</span>
              <span className="lp-chevron" aria-hidden="true">›</span>
            </a>
            <a className="lp-secondary" href={GITHUB} target="_blank" rel="noreferrer">
              <span>View source</span>
              <span className="lp-github" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.8c-2.8.6-3.4-1.2-3.4-1.2-.5-1.1-1.1-1.4-1.1-1.4-.9-.6.1-.6.1-.6 1 0 1.6 1 1.6 1 .9 1.6 2.4 1.1 2.9.9.1-.6.4-1.1.7-1.3-2.2-.3-4.6-1.1-4.6-4.9 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.7 0 0 .8-.3 2.8 1a9.6 9.6 0 0 1 5 0c1.9-1.3 2.8-1 2.8-1 .5 1.4.2 2.4.1 2.7.6.7 1 1.6 1 2.7 0 3.8-2.3 4.6-4.6 4.9.4.3.7 1 .7 2V21c0 .3.2.6.7.5A10 10 0 0 0 12 2Z" />
                </svg>
              </span>
            </a>
          </div>
        </div>

        <div className="lp-hero-art" aria-hidden="true">
          <span className="lp-trace lp-trace-a" />
          <span className="lp-trace lp-trace-b" />
          <span className="lp-trace lp-trace-c" />
        </div>
      </section>

      <section className="lp-proof-map" aria-label="Private proof flow">
        <div className="lp-map-line" aria-hidden="true">
          <span className="lp-map-lock lp-map-lock-left"><Icon name="lock" /></span>
          <span className="lp-map-lock lp-map-lock-right"><Icon name="lock" /></span>
          <span className="lp-map-arrow" />
        </div>

        <div className="lp-map-step">
          <span className="lp-step-label">Issuer</span>
          <span className="lp-map-orb"><Icon name="bank" /></span>
          <b>Employer or payroll system</b>
          <p>Signs the renter's income attestation without publishing the document.</p>
        </div>
        <div className="lp-map-step lp-map-step-center">
          <span className="lp-step-label">Holder</span>
          <span className="lp-map-orb lp-map-orb-main"><Icon name="user" /></span>
          <b>Renter</b>
          <p>Generates a threshold proof and presents the eligibility result with request metadata.</p>
        </div>
        <div className="lp-map-step">
          <span className="lp-step-label">Verifier</span>
          <span className="lp-map-orb"><Icon name="building" /></span>
          <b>Proptech or tenant screening</b>
          <p>Verifies the proof meets the required threshold.</p>
        </div>

        <div className="lp-result-line" aria-hidden="true">
          <span />
          <i><Icon name="check" /></i>
          <span />
        </div>
        <p className="lp-result-copy">Raw income stays hidden; the public claim contains the threshold and request metadata.</p>
      </section>

      <section className="lp-band lp-built">
        <div className="lp-band-copy">
          <h2>Built for rental eligibility</h2>
          <p>
            Gloam enables privacy-preserving income verification so platforms can make
            decisions with less friction and more trust.
          </p>
        </div>
        <div className="lp-feature-list">
          <div className="lp-feature">
            <span><Icon name="shield" /></span>
            <div>
              <b>Protect renter privacy</b>
              <p>No payslips, bank statements, or salary history are shared.</p>
            </div>
          </div>
          <div className="lp-feature">
            <span><Icon name="check" /></span>
            <div>
              <b>Satisfy requirements</b>
              <p>Verifiers get a clear yes/no for income &ge; threshold to support eligibility decisions.</p>
            </div>
          </div>
          <div className="lp-feature">
            <span><Icon name="nodes" /></span>
            <div>
              <b>Reduce friction</b>
              <p>Faster screening with less sensitive data and fewer drop-offs.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-band lp-reality">
        <h2>What is real today</h2>
        <div className="lp-reality-grid">
          <div>
            <Icon name="code" />
            <b>Compact contract</b>
            <p>Income threshold circuit with issuer-attestation checks.</p>
          </div>
          <div>
            <Icon name="terminal" />
            <b>Issuer API</b>
            <p>NestJS service signs private income attestations for the holder.</p>
          </div>
          <div>
            <Icon name="book" />
            <b>Mock demo</b>
            <p>Ana's rental story is green with replay and threshold guards.</p>
          </div>
          <div>
            <Icon name="clipboard" />
            <b>Localnet harness</b>
            <p>Real ZK proof path passed; reset/deploy tooling recreates the local stack.</p>
          </div>
          <div>
            <Icon name="shield" />
            <b>Lace guardrails</b>
            <p>Browser path tests cover missing env, attestations and progress.</p>
          </div>
          <div>
            <Icon name="nodes" />
            <b>Preprod blocked</b>
            <p>Wallet sync/deploy must pass before any live testnet claim.</p>
          </div>
        </div>
      </section>

      <section className="lp-band lp-midnight">
        <div className="lp-band-copy">
          <h2>Why Midnight</h2>
          <p>
            Gloam is built on Midnight to keep sensitive data private by default,
            while making verification simple, composable, and auditable.
          </p>
        </div>
        <div className="lp-midnight-list">
          <div>
            <i><Icon name="check" /></i>
            <span>
              <b>Raw data stays private</b>
              <p>The proof discloses the threshold and request metadata, not the source record.</p>
            </span>
          </div>
          <div>
            <i><Icon name="check" /></i>
            <span>
              <b>Minimal disclosure</b>
              <p>Minimize exposed data while preserving verifier auditability.</p>
            </span>
          </div>
          <div>
            <i><Icon name="check" /></i>
            <span>
              <b>Interoperable by design</b>
              <p>Standard primitives and APIs to integrate across platforms.</p>
            </span>
          </div>
        </div>
      </section>
    </main>
  );
}

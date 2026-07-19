const EXACT_REPLAY_ASSERTION = /Claim already (?:proven|exists) for this request/;

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function exactReplayAssertion(value) {
  return String(value ?? '').match(EXACT_REPLAY_ASSERTION)?.[0] ?? null;
}

export function redactWitnessOutput(value, witnessEnv = {}) {
  let redacted = String(value ?? '');
  for (const [key, rawValue] of Object.entries(witnessEnv)) {
    const witnessValue = String(rawValue ?? '');
    const escapedKey = escapeRegExp(key);
    redacted = redacted
      .replace(new RegExp(`("?${escapedKey}"?\\s*[:=]\\s*"?)[^\\s,"'}]+`, 'gi'), '$1[REDACTED]')
      .replace(new RegExp(`(${escapedKey}[^\\r\\n]{0,40})`, 'gi'), '[REDACTED_WITNESS_FIELD]');
    if (witnessValue.length >= 4) redacted = redacted.split(witnessValue).join('[REDACTED]');
  }
  return redacted;
}

export function safeWitnessFailureOutput(stdout, stderr, witnessEnv = {}) {
  const combined = `${stdout ?? ''}\n${stderr ?? ''}`;
  const assertion = exactReplayAssertion(combined);
  if (assertion) return `midnight-wallet-cli contract assertion: ${assertion}`;
  if (Object.keys(witnessEnv).length > 0) {
    return 'midnight-wallet-cli failed; output suppressed because private witness material was supplied.';
  }
  return redactWitnessOutput(combined, witnessEnv).trim();
}

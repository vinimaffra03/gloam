import { readFileSync } from 'node:fs';

export function readExpectedCompilerVersion(metadataPath) {
  let metadata;
  try {
    metadata = JSON.parse(readFileSync(metadataPath, 'utf8'));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Cannot read managed Compact metadata at ${metadataPath}: ${detail}`);
  }
  const version = metadata['compiler-version'];
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`Managed Compact metadata at ${metadataPath} has no valid compiler-version.`);
  }
  return version;
}

export function assertCompactCompilerVersion(expected, versionOutput, compilerLabel) {
  const found = String(versionOutput).match(/\b\d+\.\d+\.\d+\b/)?.[0];
  if (found === expected) return;

  const reported = found ?? (String(versionOutput).trim() || 'an unreadable version');
  throw new Error(
    `Compact compiler version mismatch: managed metadata expected ${expected}, but ${compilerLabel} found ${reported}. Install Compact ${expected} or point COMPACT_BIN at that exact compiler.`,
  );
}

export function managedCompactArgs(version, compilerArgs) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`Cannot select invalid Compact compiler version: ${version}`);
  }
  return ['compile', `+${version}`, ...compilerArgs];
}

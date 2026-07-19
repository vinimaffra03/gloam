import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const artifactKinds = Object.freeze([
  ['keys', 'prover'],
  ['keys', 'verifier'],
  ['zkir', 'bzkir'],
  ['zkir', 'zkir'],
]);

function isFile(path) {
  return existsSync(path) && statSync(path).isFile();
}

function proofCircuitNames(managedDir) {
  const metadataPath = join(managedDir, 'compiler', 'contract-info.json');
  if (!isFile(metadataPath)) return null;
  const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'));
  if (!Array.isArray(metadata.circuits)) {
    throw new Error(`Compact metadata at ${metadataPath} does not contain a circuits array.`);
  }
  return metadata.circuits
    .filter((circuit) => circuit?.proof === true && typeof circuit.name === 'string')
    .map((circuit) => circuit.name);
}

export function missingCompactArtifacts(managedDir) {
  const circuitNames = proofCircuitNames(managedDir);
  if (circuitNames === null) return ['compiler/contract-info.json'];

  const missing = [];
  for (const circuitName of circuitNames) {
    for (const [directory, extension] of artifactKinds) {
      const relativePath = `${directory}/${circuitName}.${extension}`;
      if (!isFile(join(managedDir, ...relativePath.split('/')))) missing.push(relativePath);
    }
  }
  return missing;
}

export async function ensureCompactArtifacts(managedDir, compile) {
  const missingBeforeCompile = missingCompactArtifacts(managedDir);
  if (missingBeforeCompile.length === 0) return false;

  await compile(missingBeforeCompile);
  const missingAfterCompile = missingCompactArtifacts(managedDir);
  if (missingAfterCompile.length > 0) {
    throw new Error(
      `Compact compilation completed but required artifacts are still missing: ${missingAfterCompile.join(', ')}`,
    );
  }
  return true;
}

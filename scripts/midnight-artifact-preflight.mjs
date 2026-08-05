#!/usr/bin/env node
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readExpectedCompilerVersion } from '../packages/contract/scripts/compact-preflight.mjs';
import { missingCompactArtifacts } from './compact-assets.mjs';
import { assertCompactArtifactManifest } from './compact-artifact-manifest.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const managedDir = join(root, 'packages', 'contract', 'src', 'managed', 'credential');
const metadataPath = join(managedDir, 'compiler', 'contract-info.json');
const expectedVersion = readExpectedCompilerVersion(metadataPath);
const missing = missingCompactArtifacts(managedDir);

if (expectedVersion !== '0.31.0') {
  throw new Error(
    `Managed Compact metadata expected ${expectedVersion}; Sprint 3.1 requires exactly 0.31.0. Recompile with Compact 0.31.0.`,
  );
}
if (missing.length > 0) {
  throw new Error(
    `Midnight artifact preflight failed; missing ${missing.join(', ')}. Run \`pnpm contract:compile\` with Compact 0.31.0 on a Midnight-enabled runner.`,
  );
}
assertCompactArtifactManifest(root);

console.log(`Midnight artifact preflight passed with Compact ${expectedVersion} and matching hashes.`);

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeCompactArtifactManifest } from '../../../scripts/compact-artifact-manifest.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const path = writeCompactArtifactManifest(root);
console.log(`Updated ${path}`);

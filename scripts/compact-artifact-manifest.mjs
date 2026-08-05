import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { requiredCompactArtifactPaths } from './compact-assets.mjs';

export const COMPACT_ARTIFACT_MANIFEST = join(
  'packages',
  'contract',
  'compact-artifacts.manifest.json',
);

function portablePath(path) {
  return path.replaceAll('\\', '/');
}

function filesBelow(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .flatMap((entry) => {
      const path = join(directory, entry);
      return statSync(path).isDirectory() ? filesBelow(path) : [path];
    })
    .sort();
}

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function hashFiles(root, paths) {
  return Object.fromEntries(paths.map((path) => [
    portablePath(relative(root, path)),
    sha256(path),
  ]));
}

function requiredFile(path, label) {
  if (!existsSync(path) || !statSync(path).isFile()) {
    throw new Error(`Compact artifact manifest cannot be created; missing ${label}: ${path}`);
  }
  return path;
}

export function createCompactArtifactManifest(rootDirectory) {
  const root = resolve(rootDirectory);
  const contractDir = join(root, 'packages', 'contract');
  const managedDir = join(contractDir, 'src', 'managed', 'credential');
  const metadataPath = requiredFile(
    join(managedDir, 'compiler', 'contract-info.json'),
    'compiler metadata',
  );
  const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'));
  const compilerVersion = metadata['compiler-version'];
  if (typeof compilerVersion !== 'string') {
    throw new Error('Compact artifact manifest cannot be created; compiler-version is missing.');
  }

  const sourcePaths = [requiredFile(join(contractDir, 'src', 'credential.compact'), 'Compact source')];
  const bindingPaths = [
    ...filesBelow(join(managedDir, 'compiler')),
    ...filesBelow(join(managedDir, 'contract')),
  ];
  if (bindingPaths.length === 0) {
    throw new Error('Compact artifact manifest cannot be created; generated bindings are missing.');
  }
  const artifactPaths = requiredCompactArtifactPaths(managedDir).map((path) =>
    requiredFile(join(managedDir, ...path.split('/')), path),
  );

  return {
    schemaVersion: 1,
    compilerVersion,
    sources: hashFiles(root, sourcePaths),
    bindings: hashFiles(root, bindingPaths),
    artifacts: hashFiles(root, artifactPaths),
  };
}

function compareSection(section, expected, actual) {
  const paths = new Set([...Object.keys(expected ?? {}), ...Object.keys(actual ?? {})]);
  for (const path of [...paths].sort()) {
    if (expected?.[path] !== actual?.[path]) {
      throw new Error(`Compact artifact manifest is stale in ${section}: ${path}`);
    }
  }
}

export function readCompactArtifactManifest(rootDirectory) {
  const path = join(resolve(rootDirectory), COMPACT_ARTIFACT_MANIFEST);
  if (!existsSync(path)) throw new Error(`Compact artifact manifest is missing: ${path}`);
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function assertCompactArtifactManifest(
  rootDirectory,
  expected = readCompactArtifactManifest(rootDirectory),
) {
  const actual = createCompactArtifactManifest(rootDirectory);
  if (expected.schemaVersion !== 1 || expected.compilerVersion !== actual.compilerVersion) {
    throw new Error('Compact artifact manifest is stale: compiler metadata changed.');
  }
  compareSection('sources', expected.sources, actual.sources);
  compareSection('bindings', expected.bindings, actual.bindings);
  compareSection('artifacts', expected.artifacts, actual.artifacts);
  return actual;
}

export function writeCompactArtifactManifest(rootDirectory) {
  const root = resolve(rootDirectory);
  const path = join(root, COMPACT_ARTIFACT_MANIFEST);
  const manifest = createCompactArtifactManifest(root);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  return path;
}

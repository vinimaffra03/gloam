import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import {
  assertCompactCompilerVersion,
  readExpectedCompilerVersion,
} from './compact-preflight.mjs';

test('reads the expected 0.31.0 compiler version from managed metadata', () => {
  const metadata = join(
    import.meta.dirname,
    '..',
    'src',
    'managed',
    'credential',
    'compiler',
    'contract-info.json',
  );

  assert.equal(readExpectedCompilerVersion(metadata), '0.31.0');
});

test('rejects a mismatched Compact compiler with an actionable version message', () => {
  assert.throws(
    () => assertCompactCompilerVersion('0.31.0', 'compact 0.32.0', 'compact'),
    /Compact compiler version mismatch.*expected 0\.31\.0.*found 0\.32\.0.*Install Compact 0\.31\.0/is,
  );
});

test('accepts the exact compiler version despite surrounding CLI text', () => {
  assert.doesNotThrow(() =>
    assertCompactCompilerVersion('0.31.0', 'Compact compiler version 0.31.0\n', 'compact'),
  );
});

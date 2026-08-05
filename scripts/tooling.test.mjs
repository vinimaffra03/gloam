import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { cleanSensitiveE2eArtifacts } from './e2e-artifacts.mjs';
import { ensureCompactArtifacts, missingCompactArtifacts } from './compact-assets.mjs';
import {
  assertCompactArtifactManifest,
  createCompactArtifactManifest,
} from './compact-artifact-manifest.mjs';
import { midnightWalletInvocation } from './midnight-wallet-cli.mjs';
import { assertNetworkDeployAllowed } from './network-deploy-guard.mjs';
import {
  buildApiServerEnv,
  buildWebServerEnv,
  discoverLocalSupabaseEnv,
} from './e2e-server-env.mjs';
import { minimalChildEnv } from './process-env.mjs';
import { submitWithReplayCheck } from './replay-check.mjs';
import {
  buildSharedWorkspacePackages,
  runPnpm,
  runSupabase,
  supabaseCommandTimeoutMs,
} from './supabase-env.mjs';
import { redactWitnessOutput, safeWitnessFailureOutput } from './witness-redaction.mjs';

function temporaryRoot() {
  return mkdtempSync(join(tmpdir(), 'gloam-tooling-'));
}

function writeProofMetadata(managedDir) {
  mkdirSync(join(managedDir, 'compiler'), { recursive: true });
  writeFileSync(
    join(managedDir, 'compiler', 'contract-info.json'),
    JSON.stringify({
      'compiler-version': '0.31.0',
      circuits: [
        { name: 'pureHelper', pure: true, proof: false },
        { name: 'proveIncomeAtLeast', pure: false, proof: true },
      ],
    }),
  );
}

function writeProofArtifacts(managedDir) {
  for (const [directory, extensions] of [
    ['keys', ['prover', 'verifier']],
    ['zkir', ['bzkir', 'zkir']],
  ]) {
    mkdirSync(join(managedDir, directory), { recursive: true });
    for (const extension of extensions) {
      writeFileSync(join(managedDir, directory, `proveIncomeAtLeast.${extension}`), 'artifact');
    }
  }
}

test('builds a minimal child environment and requires witness values to be explicit', () => {
  const env = minimalChildEnv(
    { GLOAM_USER_SECRET_HEX: 'explicit-witness' },
    {
      PATH: 'tools',
      HOME: '/home/test',
      ProgramFiles: 'C:\\Program Files',
      GLOAM_USER_SECRET_HEX: 'ambient-witness-must-not-leak',
      NPM_TOKEN: 'ambient-package-secret',
      UNRELATED_SECRET: 'ambient-secret',
    },
  );

  assert.deepEqual(env, {
    PATH: 'tools',
    HOME: '/home/test',
    ProgramFiles: 'C:\\Program Files',
    GLOAM_USER_SECRET_HEX: 'explicit-witness',
  });
});

test('invokes the exact local wallet CLI through process.execPath', () => {
  const root = temporaryRoot();
  const walletPath = join(root, 'node_modules', 'midnight-wallet-cli', 'dist', 'wallet.js');
  mkdirSync(join(walletPath, '..'), { recursive: true });
  writeFileSync(walletPath, '#!/usr/bin/env node');

  assert.deepEqual(
    midnightWalletInvocation(['localnet', 'up'], { root, execPath: 'pinned-node' }),
    {
      command: 'pinned-node',
      args: [walletPath, 'localnet', 'up'],
    },
  );
});

test('requires an explicit opt-in before deploying to any non-local network', () => {
  assert.doesNotThrow(() =>
    assertNetworkDeployAllowed('deploy', 'undeployed', {}),
  );
  assert.doesNotThrow(() =>
    assertNetworkDeployAllowed('deploy', 'preprod', { GLOAM_ALLOW_TESTNET_DEPLOY: 'true' }),
  );
  assert.doesNotThrow(() => assertNetworkDeployAllowed('address', 'preprod', {}));
  assert.doesNotThrow(() => assertNetworkDeployAllowed('balance', 'testnet', {}));

  for (const network of ['preprod', 'testnet']) {
    assert.throws(
      () => assertNetworkDeployAllowed('deploy', network, {}),
      new RegExp(`${network}.*GLOAM_ALLOW_TESTNET_DEPLOY=true`, 'i'),
    );
    assert.throws(
      () =>
        assertNetworkDeployAllowed('deploy', network, {
          GLOAM_ALLOW_TESTNET_DEPLOY: 'TRUE',
        }),
      /GLOAM_ALLOW_TESTNET_DEPLOY=true/i,
    );
  }
});

test('testnet SDK applies the deploy guard before loading a wallet seed', () => {
  const source = readFileSync(
    join(process.cwd(), 'packages', 'contract', 'scripts', 'testnet-sdk.mjs'),
    'utf8',
  );
  const guardIndex = source.indexOf('assertNetworkDeployAllowed(command, config.networkId, env)');
  const seedIndex = source.indexOf('const seedHex = loadSeedHex()');

  assert.notEqual(guardIndex, -1);
  assert.notEqual(seedIndex, -1);
  assert.ok(guardIndex < seedIndex, 'The public-network deploy guard must run before wallet loading.');
});

test('detects missing circuit-specific keys and zkir and compiles them once', async () => {
  const managedDir = join(temporaryRoot(), 'managed', 'credential');
  writeProofMetadata(managedDir);
  mkdirSync(join(managedDir, 'keys'), { recursive: true });
  mkdirSync(join(managedDir, 'zkir'), { recursive: true });

  assert.deepEqual(missingCompactArtifacts(managedDir), [
    'keys/proveIncomeAtLeast.prover',
    'keys/proveIncomeAtLeast.verifier',
    'zkir/proveIncomeAtLeast.bzkir',
    'zkir/proveIncomeAtLeast.zkir',
  ]);

  let compileCalls = 0;
  await ensureCompactArtifacts(managedDir, async () => {
    compileCalls += 1;
    writeProofArtifacts(managedDir);
  });

  assert.equal(compileCalls, 1);
  assert.deepEqual(missingCompactArtifacts(managedDir), []);
});

test('detects stale Compact sources, bindings, and proof artifacts through a tracked manifest', () => {
  const root = temporaryRoot();
  const contractDir = join(root, 'packages', 'contract');
  const managedDir = join(contractDir, 'src', 'managed', 'credential');
  mkdirSync(join(contractDir, 'src'), { recursive: true });
  writeFileSync(join(contractDir, 'src', 'credential.compact'), 'compact source');
  writeProofMetadata(managedDir);
  writeProofArtifacts(managedDir);
  mkdirSync(join(managedDir, 'contract'), { recursive: true });
  writeFileSync(join(managedDir, 'contract', 'index.js'), 'generated binding');

  const manifest = createCompactArtifactManifest(root);
  assert.doesNotThrow(() => assertCompactArtifactManifest(root, manifest));

  writeFileSync(join(contractDir, 'src', 'credential.compact'), 'changed compact source');
  assert.throws(
    () => assertCompactArtifactManifest(root, manifest),
    /Compact artifact manifest is stale.*credential\.compact/is,
  );
});

test('Supabase status has a 30 second timeout and diagnoses an unresponsive Docker daemon', () => {
  let invocation;
  const timeoutError = Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' });

  assert.throws(
    () =>
      runSupabase(['status', '-o', 'json'], {
        capture: true,
        spawnSyncImpl(command, args, options) {
          invocation = { command, args, options };
          return { error: timeoutError, status: null, stdout: '', stderr: '' };
        },
      }),
    /supabase status .*timed out after 30s.*Docker daemon/is,
  );

  assert.equal(supabaseCommandTimeoutMs(['status'], {}), 30_000);
  assert.equal(invocation.options.timeout, 30_000);
  assert.equal(invocation.options.killSignal, 'SIGKILL');
});

test('Supabase command defaults and override cover start, reset, and stop', () => {
  assert.equal(supabaseCommandTimeoutMs(['start'], {}), 300_000);
  assert.equal(supabaseCommandTimeoutMs(['db', 'reset', '--local'], {}), 300_000);
  assert.equal(supabaseCommandTimeoutMs(['stop'], {}), 60_000);
  assert.equal(
    supabaseCommandTimeoutMs(['status'], { GLOAM_SUPABASE_STATUS_TIMEOUT_MS: '4321' }),
    4_321,
  );
  assert.equal(
    supabaseCommandTimeoutMs(['status'], { GLOAM_SUPABASE_STATUS_TIMEOUT_MS: '90000' }),
    30_000,
  );
});

test('runPnpm accepts a configurable timeout', () => {
  let invocation;
  runPnpm(
    ['test:e2e'],
    { GLOAM_E2E_SENSITIVE: '1' },
    {
      timeoutMs: 12_345,
      sourceEnv: { PATH: 'tools', npm_execpath: 'pnpm-entry.cjs' },
      spawnSyncImpl(command, args, options) {
        invocation = { command, args, options };
        return { status: 0, stdout: '', stderr: '' };
      },
    },
  );

  assert.equal(invocation.options.timeout, 12_345);
  assert.equal(invocation.options.env.GLOAM_E2E_SENSITIVE, '1');
  assert.equal('npm_execpath' in invocation.options.env, false);
});

test('Supabase harnesses build their shared workspace packages on a clean checkout', () => {
  let args;
  buildSharedWorkspacePackages((received) => {
    args = received;
    return { status: 0 };
  });

  assert.deepEqual(args, [
    '--filter',
    '@gloam/domain',
    '--filter',
    '@gloam/contract',
    'build',
  ]);

  for (const harness of ['supabase-test.mjs', 'supabase-e2e.mjs']) {
    const source = readFileSync(join(process.cwd(), 'scripts', harness), 'utf8');
    assert.match(source, /buildSharedWorkspacePackages\(\)/);
  }
});

test('sensitive E2E cleanup removes auth and Playwright output but preserves QA screenshots', () => {
  const root = temporaryRoot();
  const authFile = join(root, 'e2e', '.auth', 'operator.json');
  const traceFile = join(root, 'e2e', '.artifacts', 'test-results', 'failure', 'trace.zip');
  const screenshotFile = join(root, 'e2e', '.artifacts', 'screenshots', 'qa-owned.png');
  for (const file of [authFile, traceFile, screenshotFile]) {
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, file);
  }

  cleanSensitiveE2eArtifacts(root);

  assert.throws(() => readFileSync(authFile));
  assert.throws(() => readFileSync(traceFile));
  assert.equal(readFileSync(screenshotFile, 'utf8'), screenshotFile);
});

test('builds separate allowlisted API and web server environments', () => {
  const sourceEnv = {
    PATH: 'tools',
    GLOAM_DATABASE_URL: 'ambient-database-must-not-leak',
    UNRELATED_SECRET: 'ambient-secret',
  };
  const common = {
    nodeEnv: 'development',
    apiUrl: 'http://127.0.0.1:3001',
    webUrl: 'http://127.0.0.1:3113',
    supabaseUrl: 'http://127.0.0.1:44321',
    supabasePublishableKey: 'publishable',
  };
  const apiEnv = buildApiServerEnv(
    { ...common, apiPort: '3001', databaseUrl: 'explicit-database' },
    sourceEnv,
  );
  const webEnv = buildWebServerEnv(common, sourceEnv);

  assert.equal(apiEnv.GLOAM_DATABASE_URL, 'explicit-database');
  assert.equal(webEnv.GLOAM_DATABASE_URL, undefined);
  assert.equal(apiEnv.UNRELATED_SECRET, undefined);
  assert.equal(webEnv.UNRELATED_SECRET, undefined);
  assert.equal(webEnv.NEXT_PUBLIC_GLOAM_API_URL, common.apiUrl);
  assert.equal(webEnv.GLOAM_WEB_ORIGIN, common.webUrl);
  assert.equal(webEnv.PATH, 'tools');
});

test('discovers local Supabase through the bounded shared CLI helper', () => {
  let calls = 0;
  const result = discoverLocalSupabaseEnv({}, () => {
    calls += 1;
    return {
      apiUrl: 'http://127.0.0.1:44321',
      databaseUrl: 'postgresql://local',
      publishableKey: 'publishable',
    };
  });

  assert.equal(calls, 1);
  assert.equal(result.databaseUrl, 'postgresql://local');
  assert.equal(result.publishableKey, 'publishable');
});

test('redacts witness values while preserving an exact replay assertion', () => {
  const witnessEnv = {
    GLOAM_USER_SECRET_HEX: 'a'.repeat(64),
    GLOAM_ATTESTED_INCOME_MINOR: '850000',
    GLOAM_ATTESTATION_ANN_X: '12345678901234567890',
  };
  const raw = [
    `GLOAM_USER_SECRET_HEX=${witnessEnv.GLOAM_USER_SECRET_HEX}`,
    `income=${witnessEnv.GLOAM_ATTESTED_INCOME_MINOR}`,
    `announcement=${witnessEnv.GLOAM_ATTESTATION_ANN_X}`,
    'Assertion failed: Claim already proven for this request',
  ].join('\n');
  const redacted = redactWitnessOutput(raw, witnessEnv);
  const safeFailure = safeWitnessFailureOutput(raw, '', witnessEnv);

  for (const value of Object.values(witnessEnv)) {
    assert.equal(redacted.includes(value), false);
    assert.equal(safeFailure.includes(value), false);
  }
  assert.match(safeFailure, /Claim already proven for this request/);
  assert.doesNotMatch(safeFailure, /GLOAM_USER_SECRET_HEX/);
});

test('submits the exact same proof claim twice and requires exact rejection with unchanged state', async () => {
  const args = ['contract', 'call', '--circuit', 'proveIncomeAtLeast'];
  const witnessEnv = { GLOAM_USER_SECRET_HEX: 'private' };
  const calls = [];
  const snapshots = [
    { providers: '1', provenClaims: '1', usedNullifiers: '1', claim: { thresholdMinor: '600000' } },
    { providers: '1', provenClaims: '1', usedNullifiers: '1', claim: { thresholdMinor: '600000' } },
  ];

  const result = await submitWithReplayCheck(
    (actualArgs, actualEnv) => {
      calls.push({ actualArgs, actualEnv });
      if (calls.length === 2) {
        throw new Error('CLI wrapper: Assertion failed: Claim already proven for this request at circuit');
      }
      return '{"ok":true}';
    },
    args,
    witnessEnv,
    { readState: async () => snapshots.shift() },
  );

  assert.equal(result.output, '{"ok":true}');
  assert.match(result.replayError, /already proven/);
  assert.deepEqual(result.beforeState, result.afterState);
  assert.equal(calls[0].actualArgs, args);
  assert.equal(calls[1].actualArgs, args);
  assert.equal(calls[0].actualEnv, witnessEnv);
  assert.equal(calls[1].actualEnv, witnessEnv);
});

test('accepts the second exact Compact replay assertion through wrapper text', async () => {
  let calls = 0;
  const result = await submitWithReplayCheck(
    () => {
      calls += 1;
      if (calls === 2) throw new Error('error: Claim already exists for this request [code=assert]');
      return 'accepted';
    },
    ['same'],
    { WITNESS: 'same' },
    { readState: async () => ({ provenClaims: '1', usedNullifiers: '1' }) },
  );
  assert.match(result.replayError, /already exists/);
});

test('rejects broad replay-like transport errors', async () => {
  for (const message of [
    'replay transport failed',
    'nullifier query timed out',
    'usedNullifiers unavailable',
    'provenClaims indexer error',
  ]) {
    let calls = 0;
    await assert.rejects(
      submitWithReplayCheck(
        () => {
          calls += 1;
          if (calls === 2) throw new Error(message);
          return 'accepted';
        },
        ['same'],
        { WITNESS: 'same' },
        { readState: async () => ({ provenClaims: '1', usedNullifiers: '1' }) },
      ),
      /unexpected reason/,
    );
  }
});

test('fails if typed ledger state changes after rejected replay', async () => {
  let calls = 0;
  let reads = 0;
  await assert.rejects(
    submitWithReplayCheck(
      () => {
        calls += 1;
        if (calls === 2) throw new Error('Claim already proven for this request');
        return 'accepted';
      },
      ['same'],
      { WITNESS: 'same' },
      {
        readState: async () =>
          reads++ === 0
            ? { provenClaims: '1', usedNullifiers: '1' }
            : { provenClaims: '2', usedNullifiers: '2' },
      },
    ),
    /ledger state changed/i,
  );
});

test('fails if a repeated proof claim is accepted', async () => {
  await assert.rejects(
    submitWithReplayCheck(
      () => 'accepted',
      ['same'],
      { WITNESS: 'same' },
      { readState: async () => ({ provenClaims: '1', usedNullifiers: '1' }) },
    ),
    /Replay submission unexpectedly succeeded/,
  );
});

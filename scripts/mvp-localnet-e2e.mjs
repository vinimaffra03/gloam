#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureCompactArtifacts, missingCompactArtifacts } from './compact-assets.mjs';
import { cleanSensitiveE2eArtifacts } from './e2e-artifacts.mjs';
import { buildApiServerEnv, buildWebServerEnv } from './e2e-server-env.mjs';
import { midnightWalletInvocation } from './midnight-wallet-cli.mjs';
import { minimalChildEnv, positiveTimeout } from './process-env.mjs';
import { readSupabaseEnv, runSupabase } from './supabase-env.mjs';

const scriptPath = fileURLToPath(import.meta.url);
const root = resolve(dirname(scriptPath), '..');
const apiMain = join(root, 'apps', 'api', 'dist', 'main.js');
const localEnvPath = join(root, '.env.local');
const managedCredentialDir = join(root, 'packages', 'contract', 'src', 'managed', 'credential');

export function redactSecrets(value) {
  return String(value ?? '')
    .replace(/#token=[A-Za-z0-9._~-]+/gi, '#token=[REDACTED]')
    .replace(/%23token%3D[A-Za-z0-9._~%-]+/gi, '%23token%3D[REDACTED]')
    .replace(/(authorization\s*:\s*holder\s+)[^\s,;"']+/gi, '$1[REDACTED]')
    .replace(/("holderUrl"\s*:\s*"[^"#]*#token=)[^"]+/gi, '$1[REDACTED]');
}

export function parseDotEnvText(text) {
  const entries = {};
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const index = line.indexOf('=');
    if (index === -1) continue;
    const key = line.slice(0, index).trim();
    let value = line.slice(index + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    entries[key] = value;
  }
  return entries;
}

export async function findFreePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Could not allocate a local TCP port.')));
        return;
      }
      const { port } = address;
      server.close((error) => (error ? reject(error) : resolvePort(port)));
    });
  });
}

function parseLocalEnv() {
  if (!existsSync(localEnvPath)) return {};
  return parseDotEnvText(readFileSync(localEnvPath, 'utf8'));
}

function must(value, name) {
  if (!value) throw new Error(`${name} is required for the product localnet E2E.`);
  return value;
}

function phase(message) {
  process.stderr.write(`\n[mvp-localnet] ${message}\n`);
}

function redactedWriter(stream) {
  let pending = '';
  return {
    write(chunk) {
      pending += chunk.toString();
      const boundary = pending.lastIndexOf('\n');
      if (boundary === -1) return;
      stream.write(redactSecrets(pending.slice(0, boundary + 1)));
      pending = pending.slice(boundary + 1);
    },
    flush() {
      if (pending) stream.write(redactSecrets(pending));
      pending = '';
    },
  };
}

function pnpmInvocation(args) {
  if (process.env.npm_execpath && existsSync(process.env.npm_execpath)) {
    return { command: process.execPath, args: [process.env.npm_execpath, ...args] };
  }
  return {
    command: process.platform === 'win32' ? 'corepack.cmd' : 'corepack',
    args: ['pnpm@9.12.3', ...args],
  };
}

function runCommand(command, args, options = {}) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd ?? root,
      env: minimalChildEnv(options.env),
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const stdout = redactedWriter(process.stdout);
    const stderr = redactedWriter(process.stderr);
    child.stdout.on('data', (chunk) => stdout.write(chunk));
    child.stderr.on('data', (chunk) => stderr.write(chunk));
    let timedOut = false;
    const timer = options.timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          child.kill('SIGKILL');
        }, options.timeoutMs)
      : undefined;
    child.once('error', (error) => {
      if (timer) clearTimeout(timer);
      reject(error);
    });
    child.once('exit', (code, signal) => {
      if (timer) clearTimeout(timer);
      stdout.flush();
      stderr.flush();
      if (timedOut) {
        reject(
          new Error(
            `${options.label ?? command} timed out after ${Math.round(options.timeoutMs / 1000)}s.`,
          ),
        );
        return;
      }
      if (code === 0 || options.allowFailure) {
        resolveRun({ code: code ?? 1, signal });
        return;
      }
      reject(new Error(`${options.label ?? command} exited with ${code ?? signal ?? 'unknown'}.`));
    });
  });
}

function runPnpm(args, env = {}, options = {}) {
  const invocation = pnpmInvocation(args);
  return runCommand(invocation.command, invocation.args, {
    env,
    label: `pnpm ${args.join(' ')}`,
    timeoutMs:
      options.timeoutMs ?? positiveTimeout(process.env.GLOAM_PNPM_COMMAND_TIMEOUT_MS, 600_000),
  });
}

function startManaged(command, args, env) {
  const child = spawn(command, args, {
    cwd: root,
    env: minimalChildEnv(env),
    detached: process.platform !== 'win32',
    windowsHide: true,
    shell: false,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const stdout = redactedWriter(process.stdout);
  const stderr = redactedWriter(process.stderr);
  child.stdout.on('data', (chunk) => stdout.write(chunk));
  child.stderr.on('data', (chunk) => stderr.write(chunk));
  child.once('exit', () => {
    stdout.flush();
    stderr.flush();
  });
  return child;
}

async function waitForUrl(url, child, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  let lastFailure = 'not started';
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`A managed process exited with ${child.exitCode} before ${url} became ready.`);
    }
    try {
      const response = await fetch(url, { redirect: 'manual' });
      if (response.status >= 200 && response.status < 500) return;
      lastFailure = `HTTP ${response.status}`;
    } catch (error) {
      lastFailure = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 500));
  }
  throw new Error(`${url} did not become ready within ${Math.round(timeoutMs / 1000)}s (${lastFailure}).`);
}

function waitForExit(child, timeoutMs) {
  if (child.exitCode !== null) return Promise.resolve(true);
  return new Promise((resolveWait) => {
    const timer = setTimeout(() => resolveWait(false), timeoutMs);
    child.once('exit', () => {
      clearTimeout(timer);
      resolveWait(true);
    });
  });
}

async function stopManaged(child) {
  if (!child || child.exitCode !== null || !child.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], {
      stdio: 'ignore',
      windowsHide: true,
      env: minimalChildEnv(),
      timeout: 10_000,
      killSignal: 'SIGKILL',
    });
    await waitForExit(child, 5_000);
    return;
  }

  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    return;
  }
  if (!(await waitForExit(child, 5_000))) {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      // The process group exited between the timeout and the kill attempt.
    }
  }
}

function localnetIsRunning() {
  const result = spawnSync('docker', ['inspect', '-f', '{{.State.Running}}', 'node'], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
    env: minimalChildEnv(),
    timeout: 30_000,
    killSignal: 'SIGKILL',
  });
  if (result.error?.code === 'ETIMEDOUT') {
    throw new Error('docker inspect timed out after 30s. Check that the Docker daemon is running and responsive.');
  }
  if (result.error) {
    throw new Error(`docker inspect could not start: ${result.error.message}. Check the Docker daemon.`);
  }
  if (result.status !== 0 && /daemon|docker_engine|connect|pipe/i.test(result.stderr ?? '')) {
    throw new Error(`docker inspect could not reach the Docker daemon: ${result.stderr.trim()}`);
  }
  return result.status === 0 && result.stdout.trim() === 'true';
}

async function stopLocalnetStartedHere() {
  const invocation = midnightWalletInvocation(['localnet', 'down']);
  await runCommand(invocation.command, invocation.args, {
    cwd: join(root, 'packages', 'contract'),
    label: 'midnight localnet down',
    allowFailure: true,
    timeoutMs: 60_000,
  });
}

export async function main() {
  const localnetWasRunning = localnetIsRunning();
  const initialSupabase = runSupabase(['status', '-o', 'json'], {
    capture: true,
    allowFailure: true,
  });
  const supabaseStartedHere = initialSupabase.status !== 0;
  let apiProcess;
  let webProcess;

  try {
    const missingArtifacts = missingCompactArtifacts(managedCredentialDir);
    if (missingArtifacts.length > 0) {
      phase(`Compiling missing ignored Compact assets: ${missingArtifacts.join(', ')}.`);
      await ensureCompactArtifacts(managedCredentialDir, () =>
        runPnpm(['contract:compile'], {}, {
          timeoutMs: positiveTimeout(process.env.GLOAM_COMPACT_COMPILE_TIMEOUT_MS, 600_000),
        }),
      );
    }

    phase('Building domain, contract and API prerequisites.');
    await runPnpm([
      '--filter',
      '@gloam/domain',
      '--filter',
      '@gloam/contract',
      '--filter',
      '@gloam/api',
      'build',
    ]);

    phase('Resetting, funding and deploying the undeployed Midnight localnet.');
    await runPnpm(['localnet:reset'], {
      GLOAM_PROOF_TIMEOUT_MS: process.env.GLOAM_PROOF_TIMEOUT_MS ?? '120000',
    });

    phase('Resetting and seeding the private local Supabase schema.');
    if (supabaseStartedHere) runSupabase(['start']);
    runSupabase(['db', 'reset', '--local']);
    await runPnpm(['supabase:seed-pilot']);
    const supabase = readSupabaseEnv();

    const local = parseLocalEnv();
    const network = must(local.MIDNIGHT_NETWORK, 'MIDNIGHT_NETWORK');
    if (network !== 'undeployed') {
      throw new Error('The product localnet E2E refuses every Midnight network except undeployed.');
    }
    const contractAddress = must(local.MIDNIGHT_CONTRACT_ADDRESS, 'MIDNIGHT_CONTRACT_ADDRESS');
    const indexerWs = must(local.MIDNIGHT_INDEXER_WS_URL, 'MIDNIGHT_INDEXER_WS_URL');
    const providerKeyFile = must(local.PROVIDER_KEY_FILE, 'PROVIDER_KEY_FILE');
    const apiPort = await findFreePort();
    let webPort = await findFreePort();
    while (webPort === apiPort) webPort = await findFreePort();
    const apiUrl = `http://127.0.0.1:${apiPort}`;
    const webUrl = `http://127.0.0.1:${webPort}`;
    const indexerUrl = indexerWs.replace(/^ws/, 'http').replace(/\/ws$/, '');

    const chainEnv = {
      MIDNIGHT_NETWORK: network,
      MIDNIGHT_WALLET: local.MIDNIGHT_WALLET ?? 'gloam-dev',
      MIDNIGHT_CONTRACT_ADDRESS: contractAddress,
      MIDNIGHT_NODE_URL: local.MIDNIGHT_NODE_URL ?? 'ws://127.0.0.1:9944',
      MIDNIGHT_INDEXER_URL: indexerUrl,
      MIDNIGHT_INDEXER_WS_URL: indexerWs,
      MIDNIGHT_PROOF_SERVER_URL:
        local.MIDNIGHT_PROOF_SERVER_URL ?? 'http://127.0.0.1:6300',
      PROVIDER_KEY_FILE: providerKeyFile,
      ...(local.GLOAM_USER_SECRET_FILE
        ? { GLOAM_USER_SECRET_FILE: local.GLOAM_USER_SECRET_FILE }
        : {}),
    };
    const commonServerConfig = {
      nodeEnv: 'development',
      apiUrl,
      webUrl,
      supabaseUrl: must(supabase.apiUrl, 'Supabase API URL'),
      supabasePublishableKey: must(supabase.publishableKey, 'Supabase publishable key'),
      proofTimeoutMs: process.env.GLOAM_PROOF_TIMEOUT_MS ?? '120000',
      midnightNetwork: network,
      midnightContractAddress: contractAddress,
      midnightIndexerUrl: indexerUrl,
      midnightIndexerWsUrl: indexerWs,
    };
    const apiEnv = buildApiServerEnv({
      ...commonServerConfig,
      apiPort: String(apiPort),
      databaseUrl: must(supabase.databaseUrl, 'Supabase database URL'),
      sandboxIssuerEnabled: 'true',
      providerKeyFile,
    });
    const webEnv = buildWebServerEnv({
      ...commonServerConfig,
      productProofMode: 'localnet',
      localnetHolderEnabled: 'true',
      midnightWallet: chainEnv.MIDNIGHT_WALLET,
      midnightNodeUrl: chainEnv.MIDNIGHT_NODE_URL,
      midnightProofServerUrl: chainEnv.MIDNIGHT_PROOF_SERVER_URL,
    });

    phase(`Starting isolated API and web processes on ports ${apiPort} and ${webPort}.`);
    if (!existsSync(apiMain)) throw new Error('The API build did not create apps/api/dist/main.js.');
    apiProcess = startManaged(process.execPath, [apiMain], apiEnv);
    const webInvocation = pnpmInvocation([
      '--filter',
      '@gloam/web',
      'dev',
      '--hostname',
      '127.0.0.1',
      '--port',
      String(webPort),
    ]);
    webProcess = startManaged(webInvocation.command, webInvocation.args, webEnv);
    await Promise.all([
      waitForUrl(`${apiUrl}/health`, apiProcess),
      waitForUrl(`${webUrl}/login`, webProcess),
    ]);

    phase('Running the sensitive Playwright product journey (one real ZK proof).');
    await runPnpm(
      [
        'exec',
        'playwright',
        'test',
        'e2e/mvp-localnet-flow.spec.ts',
        '--project=mvp-localnet',
      ],
      {
        GLOAM_E2E_API_URL: apiUrl,
        GLOAM_E2E_MAILPIT_URL: 'http://127.0.0.1:44324',
        GLOAM_E2E_MANAGED_SERVERS: '1',
        GLOAM_E2E_MVP_LOCALNET: '1',
        GLOAM_E2E_SENSITIVE: '1',
        GLOAM_E2E_SUPABASE_URL: supabase.apiUrl,
        GLOAM_E2E_WEB_URL: webUrl,
        NEXT_PUBLIC_SUPABASE_URL: supabase.apiUrl,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: supabase.publishableKey,
      },
    );
    phase('Product localnet E2E passed.');
  } finally {
    phase('Stopping only API and web process trees started by this harness.');
    await Promise.all([stopManaged(webProcess), stopManaged(apiProcess)]);
    cleanSensitiveE2eArtifacts(root);
    if (supabaseStartedHere && process.env.GLOAM_KEEP_SUPABASE !== '1') {
      runSupabase(['stop'], { allowFailure: true });
    }
    if (!localnetWasRunning && process.env.GLOAM_KEEP_LOCALNET !== '1') {
      await stopLocalnetStartedHere();
    }
  }
}

const isMain =
  process.argv[1] && resolve(process.argv[1]).toLowerCase() === resolve(scriptPath).toLowerCase();
if (isMain) {
  main().catch((error) => {
    console.error(redactSecrets(error instanceof Error ? error.message : String(error)));
    process.exitCode = 1;
  });
}

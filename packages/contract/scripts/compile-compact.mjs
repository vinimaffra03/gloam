import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { minimalChildEnv } from '../../../scripts/process-env.mjs';
import {
  assertCompactCompilerVersion,
  managedCompactArgs,
  readExpectedCompilerVersion,
} from './compact-preflight.mjs';

const scriptPath = fileURLToPath(import.meta.url);
const contractDir = resolve(dirname(scriptPath), '..');
const metadataPath = join(
  contractDir,
  'src',
  'managed',
  'credential',
  'compiler',
  'contract-info.json',
);
const compilerArgs = ['src/credential.compact', 'src/managed/credential'];

function invoke(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: contractDir,
    env: minimalChildEnv(),
    encoding: options.capture ? 'utf8' : undefined,
    stdio: options.capture ? 'pipe' : 'inherit',
  });
  const label = options.label ?? command;
  if (result.error) {
    throw new Error(
      `Could not run ${label}: ${result.error.message}. Install Compact ${options.expectedVersion} or set COMPACT_BIN to that compiler.`,
    );
  }
  if (result.status !== 0) {
    const detail = options.capture
      ? `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim()
      : '';
    throw new Error(`${label} exited with ${result.status}${detail ? `: ${detail}` : ''}`);
  }
  return `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
}

function runDirectCompiler(command, compileArgs, expectedVersion, label = command) {
  const versionOutput = invoke(command, ['--version'], {
    capture: true,
    expectedVersion,
    label: `${label} --version`,
  });
  assertCompactCompilerVersion(expectedVersion, versionOutput, label);
  invoke(command, compileArgs, { expectedVersion, label });
}

function runManagedCompiler(command, compileArgs, expectedVersion, label = command) {
  const versionOutput = invoke(command, managedCompactArgs(expectedVersion, ['--version']), {
    capture: true,
    expectedVersion,
    label: `${label} compiler ${expectedVersion}`,
  });
  assertCompactCompilerVersion(expectedVersion, versionOutput, `${label} compiler`);
  invoke(command, managedCompactArgs(expectedVersion, compileArgs), { expectedVersion, label });
}

export function main() {
  const expectedVersion = readExpectedCompilerVersion(metadataPath);
  const explicitCompiler = process.env.COMPACT_BIN?.trim();
  if (explicitCompiler) {
    runDirectCompiler(explicitCompiler, compilerArgs, expectedVersion, 'COMPACT_BIN');
    return;
  }

  if (process.platform !== 'win32') {
    runManagedCompiler('compact', compilerArgs, expectedVersion);
    return;
  }

  const drivePath = /^([a-zA-Z]):[\\/](.*)$/.exec(contractDir);
  if (!drivePath) {
    throw new Error(
      `Cannot map ${contractDir} into WSL. Set COMPACT_BIN to Compact ${expectedVersion}.`,
    );
  }

  const wslDirectory = `/mnt/${drivePath[1].toLowerCase()}/${drivePath[2].replaceAll('\\', '/')}`.replaceAll(
    "'",
    "'\\''",
  );
  const versionOutput = invoke(
    'wsl.exe',
    ['sh', '-lc', `compact compile +${expectedVersion} --version`],
    {
    capture: true,
    expectedVersion,
      label: `WSL Compact compiler ${expectedVersion}`,
    },
  );
  assertCompactCompilerVersion(expectedVersion, versionOutput, 'WSL Compact compiler');
  invoke(
    'wsl.exe',
    [
      'sh',
      '-lc',
      `cd '${wslDirectory}' && compact compile +${expectedVersion} src/credential.compact src/managed/credential`,
    ],
    { expectedVersion, label: 'WSL compact' },
  );
}

const isMain =
  process.argv[1] && resolve(process.argv[1]).toLowerCase() === resolve(scriptPath).toLowerCase();
if (isMain) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

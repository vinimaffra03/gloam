import { spawnSync } from 'node:child_process';
import process from 'node:process';

const compilerArgs = ['compile', 'src/credential.compact', 'src/managed/credential'];

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    env: process.env,
    stdio: 'inherit',
  });

  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}

const explicitCompiler = process.env.COMPACT_BIN?.trim();
if (explicitCompiler) {
  run(explicitCompiler, compilerArgs);
}

if (process.platform !== 'win32') {
  run('compact', compilerArgs);
}

const drivePath = /^([a-zA-Z]):[\\/](.*)$/.exec(process.cwd());
if (!drivePath) {
  throw new Error(
    'Cannot map the current directory into WSL. Set COMPACT_BIN to the compiler executable.',
  );
}

const wslDirectory = `/mnt/${drivePath[1].toLowerCase()}/${drivePath[2].replaceAll('\\', '/')}`.replaceAll(
  "'",
  "'\\''",
);
run('wsl.exe', [
  'sh',
  '-lc',
  `cd '${wslDirectory}' && compact compile src/credential.compact src/managed/credential`,
]);

const INHERITED_ENV_KEYS = Object.freeze([
  'PATH',
  'PATHEXT',
  'SYSTEMROOT',
  'WINDIR',
  'COMSPEC',
  'TEMP',
  'TMP',
  'HOME',
  'USERPROFILE',
  'HOMEDRIVE',
  'HOMEPATH',
  'APPDATA',
  'LOCALAPPDATA',
  'ProgramFiles',
  'ProgramFiles(x86)',
  'ProgramW6432',
  'CI',
  'TERM',
  'NO_COLOR',
  'FORCE_COLOR',
  'TZ',
]);

export function minimalChildEnv(explicit = {}, source = process.env) {
  const env = {};
  for (const key of INHERITED_ENV_KEYS) {
    if (source[key] !== undefined) env[key] = String(source[key]);
  }
  for (const [key, value] of Object.entries(explicit)) {
    if (value !== undefined && value !== null) env[key] = String(value);
  }
  return env;
}

export function positiveTimeout(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

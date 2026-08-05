import { InvalidConfigurationError } from '../errors/invalid-configuration.error.js';

const SUPPORTED_RUNTIME_ENVIRONMENTS = new Set(['development', 'test', 'production']);
const SERVICE_URLS = ['GLOAM_WEB_ORIGIN', 'GLOAM_HOLDER_BASE_URL', 'SUPABASE_URL'] as const;

function isLoopback(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

function assertServiceUrl(
  name: (typeof SERVICE_URLS)[number],
  value: string | undefined,
  nodeEnvironment: string,
): void {
  if (!value) {
    if (nodeEnvironment === 'production') {
      throw new InvalidConfigurationError(`${name} is required in production.`);
    }
    return;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new InvalidConfigurationError(`${name} must be an absolute HTTP(S) URL.`);
  }
  if (nodeEnvironment === 'production') {
    if (url.protocol !== 'https:') {
      throw new InvalidConfigurationError(`${name} must use HTTPS in production.`);
    }
    return;
  }
  if (url.protocol === 'https:') return;
  if (url.protocol !== 'http:' || !isLoopback(url.hostname)) {
    throw new InvalidConfigurationError(`${name} may use HTTP only on loopback in development or test.`);
  }
}

export function assertSupportedRuntimeEnvironment(environment: NodeJS.ProcessEnv): void {
  const nodeEnvironment = environment.NODE_ENV;
  if (!nodeEnvironment || !SUPPORTED_RUNTIME_ENVIRONMENTS.has(nodeEnvironment)) {
    throw new InvalidConfigurationError(
      'NODE_ENV must be explicitly set to development, test, or production.',
    );
  }
  for (const name of SERVICE_URLS) {
    assertServiceUrl(name, environment[name]?.trim(), nodeEnvironment);
  }
}

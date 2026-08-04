import { InvalidConfigurationError } from '../errors/invalid-configuration.error.js';

const SUPPORTED_RUNTIME_ENVIRONMENTS = new Set(['development', 'test', 'production']);

export function assertSupportedRuntimeEnvironment(environment: NodeJS.ProcessEnv): void {
  const nodeEnvironment = environment.NODE_ENV;
  if (!nodeEnvironment || !SUPPORTED_RUNTIME_ENVIRONMENTS.has(nodeEnvironment)) {
    throw new InvalidConfigurationError(
      'NODE_ENV must be explicitly set to development, test, or production.',
    );
  }
}

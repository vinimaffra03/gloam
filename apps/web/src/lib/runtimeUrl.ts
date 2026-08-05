function isLoopback(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

export function assertPublicServiceUrl(
  name: string,
  value: string,
  nodeEnvironment = process.env.NODE_ENV,
): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be an absolute HTTP(S) URL.`);
  }
  if (nodeEnvironment === 'production') {
    if (url.protocol !== 'https:') throw new Error(`${name} must use HTTPS in production.`);
  } else if (url.protocol !== 'https:' && (url.protocol !== 'http:' || !isLoopback(url.hostname))) {
    throw new Error(`${name} may use HTTP only on loopback in development or test.`);
  }
  return url.toString().replace(/\/$/, '');
}

export function requirePublicServiceUrl(
  name: string,
  value: string | undefined,
  nodeEnvironment = process.env.NODE_ENV,
): string {
  const configured = value?.trim();
  if (!configured) throw new Error(`${name} is required in ${nodeEnvironment ?? 'this environment'}.`);
  return assertPublicServiceUrl(name, configured, nodeEnvironment);
}

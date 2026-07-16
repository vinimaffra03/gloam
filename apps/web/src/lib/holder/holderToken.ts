export function readHolderToken(hash: string): string | null {
  if (!hash.startsWith('#')) return null;
  const params = new URLSearchParams(hash.slice(1));
  const tokens = params.getAll('token');
  if (tokens.length !== 1) return null;
  const token = tokens[0]?.trim();
  return token ? token : null;
}

export function holderUrlWithoutFragment(url: Pick<URL, 'pathname' | 'search'>): string {
  return `${url.pathname}${url.search}`;
}

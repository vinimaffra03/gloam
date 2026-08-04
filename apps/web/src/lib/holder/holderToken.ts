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

interface HolderLocation extends Pick<URL, 'hash' | 'pathname' | 'search'> {}

interface HolderHistory {
  state: unknown;
  replaceState(state: unknown, title: string, url?: string | URL | null): void;
}

export function captureHolderToken(
  location: HolderLocation,
  history: HolderHistory,
): string | null {
  const token = readHolderToken(location.hash);
  history.replaceState(history.state, '', holderUrlWithoutFragment(location));
  return token;
}

const BOOTSTRAP_CONSUMER = '__gloamConsumeHolderToken';

export const HOLDER_TOKEN_BOOTSTRAP_SCRIPT = `(()=>{const w=window;if(!w.location.pathname.startsWith('/prove/'))return;const p=new URLSearchParams(w.location.hash.startsWith('#')?w.location.hash.slice(1):'');const t=p.getAll('token');let v=t.length===1&&t[0].trim()?t[0].trim():null;w.history.replaceState(w.history.state,'',w.location.pathname+w.location.search);Object.defineProperty(w,'${BOOTSTRAP_CONSUMER}',{configurable:true,enumerable:false,value:()=>{const n=v;v=null;delete w.${BOOTSTRAP_CONSUMER};return n;}});})();`;

export function consumeBootstrappedHolderToken(
  browser: object = window,
): string | null | undefined {
  const consume = (browser as Record<string, unknown>)[BOOTSTRAP_CONSUMER];
  return typeof consume === 'function' ? consume() : undefined;
}

export function clearBootstrappedHolderToken(
  browser: object | undefined = typeof window === 'undefined' ? undefined : window,
): void {
  if (browser && BOOTSTRAP_CONSUMER in browser) {
    delete (browser as Record<string, unknown>)[BOOTSTRAP_CONSUMER];
  }
}

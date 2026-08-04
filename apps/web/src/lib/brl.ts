const UINT64_MAX = (1n << 64n) - 1n;

export class InvalidBrlAmountError extends Error {
  constructor() {
    super('Enter a whole BRL amount within the supported protocol range.');
    this.name = 'InvalidBrlAmountError';
  }
}

export function parseWholeBrlToMinor(input: string): string {
  const amount = input.trim().replace(/^R\$\s*/i, '');
  const isPlainWhole = /^\d+$/.test(amount);
  const isGroupedWhole = /^\d{1,3}(?:[.]\d{3})+$/.test(amount) || /^\d{1,3}(?: \d{3})+$/.test(amount);
  const normalized = amount.replace(/[.\s]/g, '');

  if ((!isPlainWhole && !isGroupedWhole) || !/^\d+$/.test(normalized)) {
    throw new InvalidBrlAmountError();
  }

  const whole = BigInt(normalized);
  const minor = whole * 100n;
  if (minor === 0n || minor > UINT64_MAX) {
    throw new InvalidBrlAmountError();
  }

  return minor.toString();
}

export function formatBrlFromMinor(input: string): string {
  if (!/^\d+$/.test(input)) return 'Unavailable';
  const minor = BigInt(input);
  const whole = minor / 100n;
  const cents = (minor % 100n).toString().padStart(2, '0');
  return `R$\u00a0${whole.toLocaleString('pt-BR')},${cents}`;
}

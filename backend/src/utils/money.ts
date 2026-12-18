import { BadRequestError } from './errors.js';

/**
 * Stellar issued assets (including USDC) use 7 decimal places
 * (1 asset unit = 10,000,000 asset base units).
 * All financial amounts in OrbitOps are manipulated as exact BigInt base units.
 */
export const ASSET_DECIMAL_SCALE = 7;
export const ASSET_BASE_UNITS_PER_UNIT = 10_000_000n;

const DECIMAL_INPUT_REGEX = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

export interface DecimalLike {
  toString(): string;
}

/**
 * Parses a decimal string or Decimal-like value (never raw JS float arithmetic)
 * into exact BigInt asset base units (7 decimal places).
 */
export function parseAmountToBaseUnits(input: string | DecimalLike): bigint {
  const raw = (typeof input === 'string' ? input : input.toString()).trim();
  if (!DECIMAL_INPUT_REGEX.test(raw)) {
    throw new BadRequestError(`Invalid monetary amount format: "${raw}"`, 'INVALID_AMOUNT');
  }

  const isNegative = raw.startsWith('-');
  const unsigned = raw.startsWith('-') || raw.startsWith('+') ? raw.slice(1) : raw;
  const parts = unsigned.split('.');
  if (parts.length > 2) {
    throw new BadRequestError(`Invalid monetary amount format: "${raw}"`, 'INVALID_AMOUNT');
  }

  const wholePart = parts[0] && parts[0].length > 0 ? parts[0] : '0';
  const fractionalRaw = parts[1] ?? '';

  if (fractionalRaw.length > ASSET_DECIMAL_SCALE) {
    throw new BadRequestError(
      `Amount "${raw}" exceeds maximum precision of ${ASSET_DECIMAL_SCALE.toString()} decimal places`,
      'AMOUNT_PRECISION_EXCEEDED',
    );
  }

  const fractionalPadded = fractionalRaw.padEnd(ASSET_DECIMAL_SCALE, '0');
  const combined = BigInt(wholePart) * ASSET_BASE_UNITS_PER_UNIT + BigInt(fractionalPadded);
  return isNegative ? -combined : combined;
}

/**
 * Formats exact BigInt asset base units into a fixed-point decimal string
 * (7 decimal places by default, or trimmed trailing zeros for canonical display).
 */
export function formatBaseUnitsToDecimal(baseUnits: bigint, trimTrailingZeros = false): string {
  const isNegative = baseUnits < 0n;
  const abs = isNegative ? -baseUnits : baseUnits;
  const whole = abs / ASSET_BASE_UNITS_PER_UNIT;
  const fraction = (abs % ASSET_BASE_UNITS_PER_UNIT).toString().padStart(ASSET_DECIMAL_SCALE, '0');

  let formatted: string;
  if (trimTrailingZeros) {
    const trimmedFraction = fraction.replace(/0+$/, '');
    formatted =
      trimmedFraction.length > 0 ? `${whole.toString()}.${trimmedFraction}` : whole.toString();
  } else {
    formatted = `${whole.toString()}.${fraction}`;
  }

  return isNegative && abs > 0n ? `-${formatted}` : formatted;
}

export function addBaseUnits(a: bigint, b: bigint): bigint {
  return a + b;
}

export function subtractBaseUnits(a: bigint, b: bigint): bigint {
  return a - b;
}

export function compareBaseUnits(a: bigint, b: bigint): -1 | 0 | 1 {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function assertPositiveBaseUnits(baseUnits: bigint, label = 'Amount'): void {
  if (baseUnits <= 0n) {
    throw new BadRequestError(`${label} must be greater than zero`, 'NON_POSITIVE_AMOUNT');
  }
}

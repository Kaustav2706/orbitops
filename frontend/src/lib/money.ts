/**
 * Exact decimal money utilities matching backend/src/utils/money.ts.
 * Stellar USDC uses 7 decimal places (1 unit = 10,000,000 base units).
 * Never uses IEEE-754 floating-point math for monetary values.
 */

export const ASSET_DECIMAL_SCALE = 7;
export const ASSET_BASE_UNITS_PER_UNIT = 10_000_000n;

const DECIMAL_INPUT_REGEX = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

export function parseDecimalToBaseUnits(input: string): bigint | null {
  const raw = input.trim();
  if (!DECIMAL_INPUT_REGEX.test(raw)) return null;

  const isNegative = raw.startsWith('-');
  const unsigned = raw.startsWith('-') || raw.startsWith('+') ? raw.slice(1) : raw;
  const parts = unsigned.split('.');
  if (parts.length > 2) return null;

  const wholePart = parts[0] && parts[0].length > 0 ? parts[0] : '0';
  const fractionalRaw = parts[1] ?? '';
  if (fractionalRaw.length > ASSET_DECIMAL_SCALE) return null;

  const fractionalPadded = fractionalRaw.padEnd(ASSET_DECIMAL_SCALE, '0');
  const combined = BigInt(wholePart) * ASSET_BASE_UNITS_PER_UNIT + BigInt(fractionalPadded);
  return isNegative ? -combined : combined;
}

export function isValidPositiveDecimal(input: string): boolean {
  const units = parseDecimalToBaseUnits(input);
  return units !== null && units > 0n;
}

export function isValidNonNegativeDecimal(input: string): boolean {
  const units = parseDecimalToBaseUnits(input);
  return units !== null && units >= 0n;
}

export function sumDecimalStrings(values: Array<string | null | undefined>): bigint {
  let total = 0n;
  for (const val of values) {
    if (!val) continue;
    const units = parseDecimalToBaseUnits(val);
    if (units !== null) {
      total += units;
    }
  }
  return total;
}

/**
 * Formats integer part using Indian digit grouping (e.g. 1,42,500.00)
 * while preserving exact decimal digits without float conversion.
 */
function formatIndianInteger(digits: string): string {
  const clean = digits.replace(/^0+(?=\d)/, '');
  if (clean.length <= 3) return clean;
  const lastThree = clean.slice(-3);
  const rest = clean.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedRest},${lastThree}`;
}

export function formatBaseUnitsDisplay(
  baseUnits: bigint,
  options: { indianGrouping?: boolean; minDecimals?: number } = {},
): string {
  const { indianGrouping = true, minDecimals = 2 } = options;
  const isNegative = baseUnits < 0n;
  const abs = isNegative ? -baseUnits : baseUnits;
  const whole = (abs / ASSET_BASE_UNITS_PER_UNIT).toString();
  const rawFraction = (abs % ASSET_BASE_UNITS_PER_UNIT)
    .toString()
    .padStart(ASSET_DECIMAL_SCALE, '0');
  let trimmed = rawFraction.replace(/0+$/, '');
  if (trimmed.length < minDecimals) {
    trimmed = rawFraction.slice(0, minDecimals);
  }

  const wholeFormatted = indianGrouping ? formatIndianInteger(whole) : whole;
  const prefix = isNegative && abs > 0n ? '-' : '';
  return trimmed.length > 0 ? `${prefix}${wholeFormatted}.${trimmed}` : `${prefix}${wholeFormatted}`;
}

export function formatAmountDisplay(
  amount: string | null | undefined,
  options: { indianGrouping?: boolean; minDecimals?: number } = {},
): string {
  if (!amount) return '—';
  const units = parseDecimalToBaseUnits(amount);
  if (units === null) return amount;
  return formatBaseUnitsDisplay(units, options);
}

/**
 * Converts XLM fee in stroops (7 decimals) to display string without floats.
 */
export function formatStroopsToXlm(stroops: string | number | null | undefined): string {
  if (stroops === null || stroops === undefined) return '—';
  const raw = String(stroops).trim();
  if (!/^\d+$/.test(raw)) return raw;
  const value = BigInt(raw);
  const whole = value / ASSET_BASE_UNITS_PER_UNIT;
  const fraction = (value % ASSET_BASE_UNITS_PER_UNIT)
    .toString()
    .padStart(ASSET_DECIMAL_SCALE, '0');
  return `${whole.toString()}.${fraction}`;
}

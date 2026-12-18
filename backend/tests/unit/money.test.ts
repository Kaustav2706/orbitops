import { describe, expect, it } from 'vitest';
import {
  ASSET_BASE_UNITS_PER_UNIT,
  addBaseUnits,
  assertPositiveBaseUnits,
  compareBaseUnits,
  formatBaseUnitsToDecimal,
  parseAmountToBaseUnits,
  subtractBaseUnits,
} from '../../src/utils/money.js';

describe('money utilities (BigInt asset base units)', () => {
  it('parses integer and decimal amounts without floating-point drift', () => {
    expect(parseAmountToBaseUnits('1')).toBe(ASSET_BASE_UNITS_PER_UNIT);
    expect(parseAmountToBaseUnits('0.1')).toBe(1_000_000n);
    expect(parseAmountToBaseUnits('0.2')).toBe(2_000_000n);
    expect(addBaseUnits(parseAmountToBaseUnits('0.1'), parseAmountToBaseUnits('0.2'))).toBe(
      parseAmountToBaseUnits('0.3'),
    );
    expect(parseAmountToBaseUnits('1250.1234567')).toBe(12_501_234_567n);
    expect(parseAmountToBaseUnits('.5')).toBe(5_000_000n);
  });

  it('formats BigInt base units cleanly with fixed or trimmed decimals', () => {
    expect(formatBaseUnitsToDecimal(12_501_234_567n)).toBe('1250.1234567');
    expect(formatBaseUnitsToDecimal(1_500_000_000n, true)).toBe('150');
    expect(formatBaseUnitsToDecimal(1_505_000_000n, true)).toBe('150.5');
    expect(formatBaseUnitsToDecimal(0n)).toBe('0.0000000');
  });

  it('rejects precision beyond 7 decimal places and invalid formats', () => {
    expect(() => parseAmountToBaseUnits('1.12345678')).toThrow(/maximum precision/i);
    expect(() => parseAmountToBaseUnits('abc')).toThrow(/Invalid monetary amount/i);
    expect(() => parseAmountToBaseUnits('')).toThrow(/Invalid monetary amount/i);
  });

  it('supports exact subtraction, comparison, and positive assertions', () => {
    const a = parseAmountToBaseUnits('100.00');
    const b = parseAmountToBaseUnits('25.25');
    expect(subtractBaseUnits(a, b)).toBe(parseAmountToBaseUnits('74.75'));
    expect(compareBaseUnits(a, b)).toBe(1);
    expect(compareBaseUnits(b, a)).toBe(-1);
    expect(compareBaseUnits(a, a)).toBe(0);
    expect(() => {
      assertPositiveBaseUnits(0n);
    }).toThrow(/greater than zero/i);
    expect(() => {
      assertPositiveBaseUnits(-1n);
    }).toThrow(/greater than zero/i);
  });
});

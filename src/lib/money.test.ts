import { describe, expect, it } from 'vitest';

import { formatINR, isDiscounted, toPaise } from './money';

describe('toPaise', () => {
  it('reads an API money string as integer paise', () => {
    expect(toPaise('1499.00')).toBe(149900);
    expect(toPaise('0.5')).toBe(50);
    expect(toPaise('79')).toBe(7900);
    // 0.1 + 0.2 style rounding cannot happen: no floating point arithmetic on rupees.
    expect(toPaise('1234567.89')).toBe(123456789);
  });

  it('refuses anything that is not a plain non-negative amount', () => {
    for (const bad of ['', 'abc', '-5.00', '1,499.00', '12.345', '1e3'])
      expect(toPaise(bad)).toBeNull();
  });
});

describe('formatINR', () => {
  it('uses Indian digit grouping and hides .00', () => {
    expect(formatINR('1499.00')).toBe('₹1,499');
    expect(formatINR('125000.00')).toBe('₹1,25,000');
    expect(formatINR('0.00')).toBe('₹0');
  });

  it('keeps the paise when there are any', () => {
    expect(formatINR('1499.50')).toBe('₹1,499.50');
  });

  it('returns the input unchanged when it is not an amount', () => {
    expect(formatINR('n/a')).toBe('n/a');
  });
});

describe('isDiscounted', () => {
  it('is true only when the MRP is the higher amount', () => {
    expect(isDiscounted('1349.00', '1499.00')).toBe(true);
    expect(isDiscounted('1499.00', '1499.00')).toBe(false);
    expect(isDiscounted('1499.00', '999.00')).toBe(false);
    expect(isDiscounted('1499.00', null)).toBe(false);
    // Compared as amounts, not as text: "999.00" is less than "1499.00".
    expect(isDiscounted('999.00', '1499.00')).toBe(true);
  });
});

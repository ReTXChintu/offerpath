import { describe, it, expect } from 'vitest';
import { shippingFee } from './src/shipping';

describe('shippingFee', () => {
  it('charges 49 for orders under 500', () => {
    expect(shippingFee(100)).toBe(49);
    expect(shippingFee(499)).toBe(49);
  });

  it('ships free from exactly 500', () => {
    expect(shippingFee(500)).toBe(0);
    expect(shippingFee(600)).toBe(0);
  });

  it('adds 99 for express delivery', () => {
    expect(shippingFee(100, { express: true })).toBe(148);
    expect(shippingFee(600, { express: true })).toBe(99);
  });

  it('adds nothing for India', () => {
    expect(shippingFee(100, { country: 'IN' })).toBe(49);
  });

  it.each(['US', 'DE'])('adds 500 for shipping to %s', (country) => {
    expect(shippingFee(100, { country })).toBe(549);
  });

  it('adds express and abroad together', () => {
    expect(shippingFee(600, { express: true, country: 'DE' })).toBe(599);
  });

  it('rejects a negative total', () => {
    expect(() => shippingFee(-1)).toThrow(RangeError);
    expect(() => shippingFee(-1)).toThrow('cannot be negative');
  });
});

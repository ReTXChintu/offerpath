import { describe, it, expect } from 'vitest';
import { shippingFee } from './src/shipping';

// Press Run: the coverage table shows 100% for shipping.ts.
// Now press Check: most hidden bugs survive! These tests RUN every line
// but CHECK almost nothing. Replace each weak assertion with an exact one.
describe('shippingFee', () => {
  it('small order', () => {
    expect(shippingFee(100)).toBeDefined();
  });

  it('big order', () => {
    expect(shippingFee(600)).toBeDefined();
  });

  it('express', () => {
    expect(shippingFee(100, { express: true })).toBeTruthy();
  });

  it('India', () => {
    expect(shippingFee(100, { country: 'IN' })).toBeTruthy();
  });

  it('abroad', () => {
    expect(shippingFee(100, { country: 'US' })).toBeTruthy();
  });

  it('negative total', () => {
    expect(() => shippingFee(-1)).toThrow();
  });

  // TODO: also test the boundary (exactly 500) and express + abroad together.
});

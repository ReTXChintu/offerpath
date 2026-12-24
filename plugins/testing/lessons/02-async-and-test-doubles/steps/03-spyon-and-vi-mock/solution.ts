import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { checkout } from './src/checkout';
import { chargeCard } from './src/payments';

vi.mock('./src/payments');

describe('checkout', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks(); // Math.random is the real one again
  });

  it('rejects an empty cart without calling the gateway', async () => {
    await expect(checkout({ total: 0 }, 'tok_1')).rejects.toThrow('Cart is empty');
    expect(chargeCard).not.toHaveBeenCalled();
  });

  it('charges the cart total and returns a PAID order', async () => {
    vi.mocked(chargeCard).mockResolvedValue({ ok: true });
    vi.spyOn(Math, 'random').mockReturnValue(0.123456);

    const result = await checkout({ total: 500 }, 'tok_1');

    expect(chargeCard).toHaveBeenCalledWith('tok_1', 500);
    expect(result).toEqual({ status: 'PAID', orderId: 'ORD-123456' });
  });

  it('keeps the reason when the charge fails', async () => {
    vi.mocked(chargeCard).mockResolvedValue({ ok: false, error: 'Card declined' });

    const result = await checkout({ total: 500 }, 'tok_1');

    expect(result).toEqual({ status: 'FAILED', reason: 'Card declined' });
  });
});

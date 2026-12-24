import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { checkout } from './src/checkout';
import { chargeCard } from './src/payments';

// vi.mock is hoisted: it runs BEFORE the imports above.
// Every export of ./src/payments becomes an empty vi.fn(). The real bank is never called.
vi.mock('./src/payments');

describe('checkout', () => {
  beforeEach(() => {
    vi.resetAllMocks(); // forget calls and return values from the previous test
  });

  it('rejects an empty cart', async () => {
    await expect(checkout({ total: 0 }, 'tok_1')).rejects.toThrow('Cart is empty');
  });

  // TODO: a successful charge
  //   vi.mocked(chargeCard).mockResolvedValue({ ok: true });
  //   vi.spyOn(Math, 'random').mockReturnValue(0.123456);  -> orderId 'ORD-123456'
  //   check chargeCard was called with ('tok_1', 500) and the result is { status: 'PAID', orderId: 'ORD-123456' }

  // TODO: a failed charge keeps the gateway's reason
  //   vi.mocked(chargeCard).mockResolvedValue({ ok: false, error: 'Card declined' });

  // TODO: the empty cart must not reach the gateway: expect(chargeCard).not.toHaveBeenCalled()

  // TODO: afterEach -> vi.restoreAllMocks() so Math.random is real again
});

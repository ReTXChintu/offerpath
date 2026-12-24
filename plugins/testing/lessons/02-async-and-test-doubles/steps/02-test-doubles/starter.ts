import { describe, it, expect, vi } from 'vitest';
import { sendReminders, type Invoice } from './src/reminders';

const unpaid: Invoice = { id: 'INV-1', name: 'Asha', phone: '+919800000001', amount: 1200, paid: false };
const paid: Invoice = { id: 'INV-2', name: 'Ravi', phone: '+919800000002', amount: 500, paid: true };

describe('sendReminders', () => {
  it('returns 0 when there are no invoices', async () => {
    const sms = vi.fn();
    expect(await sendReminders([], sms)).toBe(0);
  });

  // TODO: sends the right text to the right phone for an unpaid invoice
  //       const sms = vi.fn().mockResolvedValue(true);
  //       expect(sms).toHaveBeenCalledWith('+919800000001', 'Hi Asha, invoice INV-1 of Rs 1200 is due.');

  // TODO: does not send an SMS for a paid invoice   (toHaveBeenCalledTimes)

  // TODO: counts only delivered SMS
  //       vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false)
});

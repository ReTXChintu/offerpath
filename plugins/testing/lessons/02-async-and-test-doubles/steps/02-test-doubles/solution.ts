import { describe, it, expect, vi } from 'vitest';
import { sendReminders, type Invoice } from './src/reminders';

const unpaid: Invoice = { id: 'INV-1', name: 'Asha', phone: '+919800000001', amount: 1200, paid: false };
const paid: Invoice = { id: 'INV-2', name: 'Ravi', phone: '+919800000002', amount: 500, paid: true };
const unpaid2: Invoice = { id: 'INV-3', name: 'Meera', phone: '+919800000003', amount: 300, paid: false };

describe('sendReminders', () => {
  it('returns 0 when there are no invoices', async () => {
    const sms = vi.fn();
    expect(await sendReminders([], sms)).toBe(0);
    expect(sms).not.toHaveBeenCalled();
  });

  it('sends the right text to the right phone for an unpaid invoice', async () => {
    const sms = vi.fn().mockResolvedValue(true);

    const sent = await sendReminders([unpaid], sms);

    expect(sent).toBe(1);
    expect(sms).toHaveBeenCalledWith('+919800000001', 'Hi Asha, invoice INV-1 of Rs 1200 is due.');
  });

  it('does not send an SMS for a paid invoice', async () => {
    const sms = vi.fn().mockResolvedValue(true);

    await sendReminders([paid, unpaid], sms);

    expect(sms).toHaveBeenCalledTimes(1);
    expect(sms.mock.calls[0][0]).toBe(unpaid.phone);
  });

  it('counts only delivered SMS', async () => {
    const sms = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    const sent = await sendReminders([unpaid, unpaid2], sms);

    expect(sent).toBe(1);
    expect(sms).toHaveBeenCalledTimes(2);
  });
});

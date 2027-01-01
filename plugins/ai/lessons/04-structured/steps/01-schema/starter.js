import { validate } from './schema.mjs';

export const ticketSchema = {
  type: 'object',
  properties: {
    category: { type: 'string' },
    urgency: { type: 'number' },
    summary: { type: 'string' },
    invoice: { type: 'string' },
  },
};

export function parseTicket(text) {
  const value = JSON.parse(text);
  const errors = validate(ticketSchema, value);
  return errors.length ? { ok: false, errors } : { ok: true, value };
}

import { validate } from './schema.mjs';

export const ticketSchema = {
  type: 'object',
  properties: {
    category: { type: 'string', enum: ['billing', 'technical', 'account', 'other'] },
    urgency: { type: 'integer', minimum: 1, maximum: 5 },
    summary: { type: 'string', minLength: 1, maxLength: 200 },
    invoice: { type: ['string', 'null'] },
  },
  required: ['category', 'urgency', 'summary', 'invoice'],
  additionalProperties: false,
};

export function parseTicket(text) {
  const json = text.trim().replace(/^```\w*\s*/, '').replace(/```$/, '');
  let value;
  try {
    value = JSON.parse(json);
  } catch {
    return { ok: false, errors: ['The reply is not valid JSON.'] };
  }
  const errors = validate(ticketSchema, value);
  return errors.length ? { ok: false, errors } : { ok: true, value };
}

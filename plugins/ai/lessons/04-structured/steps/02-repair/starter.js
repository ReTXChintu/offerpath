import { validate } from './schema.mjs';

const ticketSchema = {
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

function parseTicket(text) {
  try {
    const value = JSON.parse(text);
    const errors = validate(ticketSchema, value);
    return errors.length ? { ok: false, errors } : { ok: true, value };
  } catch {
    return { ok: false, errors: ['The reply is not valid JSON.'] };
  }
}

export async function extractTicket(llm, email) {
  const messages = [
    { role: 'system', content: 'Turn the support email into a ticket.' },
    { role: 'user', content: email },
  ];
  for (;;) {
    const { text } = await llm.chat({ messages, schema: ticketSchema, temperature: 0 });
    const parsed = parseTicket(text);
    if (parsed.ok) return parsed.value;
    // Asks the same question again, and again, and again.
  }
}

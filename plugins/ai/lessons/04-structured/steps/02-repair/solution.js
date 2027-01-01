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
  const ask = async (messages) => {
    const { text } = await llm.chat({ messages, schema: ticketSchema, temperature: 0 });
    return { text, ...parseTicket(text) };
  };
  const messages = [
    { role: 'system', content: 'Turn the support email into a ticket. Use null for an invoice that is not named.' },
    { role: 'user', content: email },
  ];

  const first = await ask(messages);
  if (first.ok) return first.value;

  const second = await ask([
    ...messages,
    { role: 'assistant', content: first.text },
    { role: 'user', content: `Your reply has these errors:\n${first.errors.join('\n')}\nSend the corrected JSON.` },
  ]);
  if (second.ok) return second.value;
  throw Object.assign(new Error('The model gave no valid ticket.'), { code: 'INVALID_REPLY', errors: second.errors });
}

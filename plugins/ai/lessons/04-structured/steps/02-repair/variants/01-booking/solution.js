import { validate } from './schema.mjs';

const bookingSchema = {
  type: 'object',
  properties: {
    service: { type: 'string', enum: ['haircut', 'colour', 'beard'] },
    people: { type: 'integer', minimum: 1, maximum: 6 },
    date: { type: ['string', 'null'], pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
  },
  required: ['service', 'people', 'date'],
  additionalProperties: false,
};

function errorsIn(text) {
  try {
    return validate(bookingSchema, JSON.parse(text));
  } catch {
    return ['The reply is not valid JSON.'];
  }
}

export async function readBooking(llm, message) {
  const messages = [
    { role: 'system', content: 'Read the booking request. Use null for a date that is not named.' },
    { role: 'user', content: message },
  ];
  const ask = async (list) => (await llm.chat({ messages: list, schema: bookingSchema, temperature: 0 })).text;

  let text = await ask(messages);
  let errors = errorsIn(text);
  if (errors.length) {
    const complaint = `Your reply has these errors:\n${errors.join('\n')}\nSend the corrected JSON.`;
    text = await ask([...messages, { role: 'assistant', content: text }, { role: 'user', content: complaint }]);
    errors = errorsIn(text);
  }
  return errors.length ? { status: 'ask_a_person', message } : { status: 'read', booking: JSON.parse(text) };
}

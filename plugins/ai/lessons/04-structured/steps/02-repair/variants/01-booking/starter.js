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

export async function readBooking(llm, message) {
  const messages = [
    { role: 'system', content: 'Read the booking request.' },
    { role: 'user', content: message },
  ];
  const { text } = await llm.chat({ messages, schema: bookingSchema, temperature: 0 });
  return { status: 'read', booking: JSON.parse(text) };
}

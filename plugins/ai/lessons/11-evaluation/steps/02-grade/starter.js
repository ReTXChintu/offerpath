import { validate } from './schema.mjs';

const verdictSchema = {
  type: 'object',
  properties: { pass: { type: 'boolean' }, reason: { type: 'string' } },
  required: ['pass', 'reason'],
  additionalProperties: false,
};

export async function gradeAnswer(llm, test, answer) {
  // Asks the model about everything, and trusts whatever it says.
  const { text } = await llm.chat({
    messages: [{ role: 'user', content: `Is this a good answer to "${test.question}"? ${answer.text}` }],
    schema: verdictSchema,
    temperature: 0,
  });
  return JSON.parse(text);
}

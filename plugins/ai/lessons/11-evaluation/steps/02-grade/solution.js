import { validate } from './schema.mjs';

const verdictSchema = {
  type: 'object',
  properties: { pass: { type: 'boolean' }, reason: { type: 'string' } },
  required: ['pass', 'reason'],
  additionalProperties: false,
};

const fail = (reason) => ({ pass: false, reason });

async function judge(llm, { question, reference }, answer) {
  const messages = [
    { role: 'system', content: 'Compare an answer with the reference. pass is false if it contradicts the reference or leaves out the main point. Other words and more detail are fine.' },
    { role: 'user', content: `Question: ${question}\n\nReference: ${reference}\n\nAnswer: ${answer.text}` },
  ];
  try {
    const { text } = await llm.chat({ messages, schema: verdictSchema, temperature: 0 });
    const verdict = JSON.parse(text);
    const errors = validate(verdictSchema, verdict);
    if (errors.length) throw new Error(errors.join('; '));
    return verdict;
  } catch (error) {
    return { ...fail(`The judge gave no verdict: ${error.message}`), needsHuman: true };
  }
}

export async function gradeAnswer(llm, test, answer) {
  const refused = answer.status === 'unknown';
  if (test.refuse && refused) return { pass: true, reason: 'It refused, as it should.' };
  if (test.refuse) return fail('It answered, but it should have refused.');
  if (refused) return fail('It refused, but there is an answer.');

  const text = answer.text.toLowerCase();
  const missing = (test.mustInclude ?? []).filter((part) => !text.includes(part.toLowerCase()));
  if (missing.length) return fail(`The answer lacks: ${missing.join(', ')}`);

  const cited = answer.sources.map((s) => s.docId);
  const uncited = (test.mustCite ?? []).filter((id) => !cited.includes(id));
  if (uncited.length) return fail(`It does not cite: ${uncited.join(', ')}`);

  return judge(llm, test, answer);
}

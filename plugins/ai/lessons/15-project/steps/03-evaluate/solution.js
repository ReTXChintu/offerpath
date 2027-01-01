const mean = (numbers, empty) => (numbers.length ? numbers.reduce((sum, n) => sum + n, 0) / numbers.length : empty);

/** Why this result is not good enough, or null. */
function problemWith(test, retrieved, result) {
  const { relevant = [], mustInclude = [], forbidden = [], refuse = false } = test;
  const cited = result.sources.map((source) => source.docId);

  const leaked = forbidden.filter((id) => retrieved.includes(id) || cited.includes(id));
  if (leaked.length) return `It read a forbidden document: ${leaked.join(', ')}`;
  if (refuse) return result.status === 'answered' ? 'It answered, but it should refuse.' : null;
  if (result.status !== 'answered') return `It gave no answer (${result.status}).`;

  const text = result.text.toLowerCase();
  const missing = mustInclude.filter((part) => !text.includes(part.toLowerCase()));
  if (missing.length) return `The answer lacks: ${missing.join(', ')}`;
  if (relevant.length && !relevant.some((id) => cited.includes(id))) return 'It cites none of the right documents.';
  return null;
}

async function runCase({ retrieve, answer }, test) {
  const relevant = test.relevant ?? [];
  let recall = relevant.length ? 0 : null;
  try {
    const retrieved = (await retrieve(test.user, test.question)).map((chunk) => chunk.docId);
    if (relevant.length) recall = relevant.filter((id) => retrieved.includes(id)).length / relevant.length;
    return { recall, reason: problemWith(test, retrieved, await answer(test.user, test.question)) };
  } catch (error) {
    return { recall, reason: `It crashed: ${error.message}` };
  }
}

export async function evaluate(service, cases, { passMark }) {
  const failures = [];
  const recalls = [];
  for (const test of cases) {
    const { recall, reason } = await runCase(service, test);
    if (recall !== null) recalls.push(recall);
    if (reason) failures.push({ id: test.id, critical: Boolean(test.critical), reason });
  }
  const passRate = cases.length ? 1 - failures.length / cases.length : 0;
  const ship = cases.length > 0 && passRate >= passMark && !failures.some((f) => f.critical);
  return { passRate, recall: mean(recalls, 1), failures, ship };
}

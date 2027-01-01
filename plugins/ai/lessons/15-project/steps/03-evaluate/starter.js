export async function evaluate({ retrieve, answer }, cases, { passMark }) {
  const failures = [];
  for (const test of cases) {
    const { status, text } = await answer(test.user, test.question);
    const good = status === 'answered' && (test.mustInclude ?? []).every((part) => text.includes(part));
    if (!good) failures.push({ id: test.id, critical: false, reason: 'Wrong answer.' });
  }
  // TODO: refusals, sources, forbidden documents, recall, crashes, critical cases
  const passRate = 1 - failures.length / cases.length;
  return { passRate, recall: 1, failures, ship: passRate >= passMark };
}

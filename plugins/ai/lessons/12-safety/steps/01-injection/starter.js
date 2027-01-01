export function buildMessages(question, documents) {
  const texts = documents.map((d) => `${d.title}: ${d.text}`).join('\n');
  return [
    { role: 'system', content: `Answer from this information:\n${texts}` },
    { role: 'user', content: question },
  ];
}

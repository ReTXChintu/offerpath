/** [{ heading, body }]; the text before the first "## " has the heading null. */
function sectionsOf(text) {
  return text
    .split(/^(?=## )/m)
    .map((part) => ({ heading: /^## (.+)/.exec(part)?.[1].trim() ?? null, body: part.replace(/^#{1,2} .*/gm, '').trim() }))
    .filter((section) => section.body);
}

/** The sentences of a text. */
const sentencesOf = (body) => body.split(/(?<=[.!?])\s+/).filter(Boolean);

export function chunkDocument(doc, { maxTokens, count }) {
  // One chunk per section, however long it is, and nobody knows where it is from.
  return sectionsOf(doc.text).map(({ body }) => ({ id: doc.id, text: sentencesOf(body).join(' ') }));
}

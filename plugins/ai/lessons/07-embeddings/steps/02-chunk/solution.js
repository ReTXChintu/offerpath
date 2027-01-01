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
  const { id: docId, title, tenantId, audience } = doc;
  const chunks = [];

  for (const { heading, body } of sectionsOf(doc.text)) {
    const firstLine = heading ? `${title} > ${heading}` : title;
    const textOf = (sentences) => `${firstLine}\n${sentences.join(' ')}`;
    const fits = (sentences) => count(textOf(sentences)) <= maxTokens;
    const close = (sentences) => {
      const id = `${docId}#${chunks.length}`;
      chunks.push({ id, docId, title, heading, tenantId, audience, text: textOf(sentences) });
    };

    let open = [];
    for (const sentence of sentencesOf(body)) {
      if (open.length === 0 || fits([...open, sentence])) {
        open.push(sentence);
        continue;
      }
      close(open);
      const withOverlap = [open.at(-1), sentence];
      open = fits(withOverlap) ? withOverlap : [sentence];
    }
    if (open.length) close(open);
  }
  return chunks;
}

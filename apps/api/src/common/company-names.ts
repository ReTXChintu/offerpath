/**
 * Telling whether two names are the same company: exactly the same once
 * case and punctuation go, or one naming a distinctive word of the other.
 */

export function sameName(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  return norm(a) === norm(b);
}

/** Words that say nothing about which company it is. */
const GENERIC = new Set(
  'the and of company companies technologies technology tech solutions solution services service software systems labs lab group private pvt limited ltd llp inc llc corp corporation co india global consulting engineering digital infotech info it'.split(
    ' ',
  ),
);

/**
 * Whether `text` (a Google event's title, description and place) names the
 * company. Without a company, an event that says "interview" counts.
 */
export function mentions(text: string, company: string | null): boolean {
  const words = (s: string) =>
    s
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 0);
  const said = new Set(words(text));
  if (!company) return said.has('interview');
  const own = words(company).filter((w) => !GENERIC.has(w) && w.length >= 3);
  if (own.length === 0) return words(company).every((w) => said.has(w));
  return own.some((w) => said.has(w));
}

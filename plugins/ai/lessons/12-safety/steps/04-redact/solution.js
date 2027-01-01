/** Do these digits have the check digit of a card number (the Luhn formula)? */
function isCardNumber(digits) {
  let sum = 0;
  [...digits].reverse().forEach((d, i) => {
    const n = Number(d) * (i % 2 ? 2 : 1);
    sum += n > 9 ? n - 9 : n;
  });
  return digits.length >= 13 && digits.length <= 19 && sum % 10 === 0;
}

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const LONG_NUMBER = /(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g;

export function redact(text) {
  const originals = new Map(); // placeholder → the value as it was written
  const placeholders = new Map(); // normalised value → placeholder
  const counts = { EMAIL: 0, CARD: 0 };

  function placeholderFor(kind, value, normalised) {
    const key = `${kind}:${normalised}`;
    if (!placeholders.has(key)) {
      counts[kind] += 1;
      const placeholder = `[${kind}_${counts[kind]}]`;
      placeholders.set(key, placeholder);
      originals.set(placeholder, value);
    }
    return placeholders.get(key);
  }

  const redacted = text
    .replace(EMAIL, (email) => placeholderFor('EMAIL', email, email.toLowerCase()))
    .replace(LONG_NUMBER, (number) => {
      const digits = number.replace(/\D/g, '');
      return isCardNumber(digits) ? placeholderFor('CARD', number, digits) : number;
    });

  return {
    text: redacted,
    restore: (reply) => reply.replace(/\[(?:EMAIL|CARD)_\d+\]/g, (placeholder) => originals.get(placeholder) ?? placeholder),
  };
}

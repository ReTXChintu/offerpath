/** Do these digits have the check digit of a card number (the Luhn formula)? */
function isCardNumber(digits) {
  let sum = 0;
  [...digits].reverse().forEach((d, i) => {
    const n = Number(d) * (i % 2 ? 2 : 1);
    sum += n > 9 ? n - 9 : n;
  });
  return digits.length >= 13 && digits.length <= 19 && sum % 10 === 0;
}

export function redact(text) {
  const redacted = text.replace(/\S+@\S+/g, '[EMAIL_1]');
  return { text: redacted, restore: (reply) => reply };
}

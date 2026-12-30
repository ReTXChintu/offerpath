export default async function check(ctx, t) {
  // Each line types a value into the real form and asks the browser.
  const says = async (selector, value) => (await ctx.validity(selector, value)) ?? {};
  const refuses = async (selector, value, flag, label, message) => {
    const v = await says(selector, value);
    t.ok(v.valid === false && (!flag || v[flag] === true), label, message);
  };
  const accepts = async (selector, value, label, message) => {
    const v = await says(selector, value);
    t.ok(v.valid === true, label, message);
  };

  await refuses('#name', '', 'valueMissing', 'An empty name is refused', 'The browser accepts an empty name. Make the field required.');
  // The browser applies minlength only to what a person typed, never to a value set by code, so this one reads the attribute.
  t.ok((await ctx.attr('#name', 'minlength')) === '2', 'The name needs at least 2 characters', 'Set the shortest allowed length of the name to 2.');
  await accepts('#name', 'Asha Verma', '"Asha Verma" is accepted', 'The browser refuses a normal name. Check the length rule.');

  await refuses('#email', '', 'valueMissing', 'An empty email is refused', 'The browser accepts an empty email. Make the field required.');
  await refuses('#email', 'asha@', 'typeMismatch', '"asha@" is refused as an email', 'Keep type="email" on the email field.');

  await accepts('#code', '', 'An empty referral code is accepted (it is optional)', 'The referral code is optional: it must not be required.');
  await refuses('#code', 'ref-2026', 'patternMismatch', '"ref-2026" is refused (lowercase)', 'The browser accepts "ref-2026". The pattern must demand three capital letters, a dash and four digits.');
  await refuses('#code', 'REF-20261', 'patternMismatch', '"REF-20261" is refused (five digits)', 'The browser accepts five digits. Ask for exactly four.');
  await accepts('#code', 'REF-2026', '"REF-2026" is accepted', 'The browser refuses "REF-2026", the format the hint shows. Check the pattern.');

  await refuses('#salary', '', 'valueMissing', 'An empty salary is refused', 'The browser accepts an empty salary. Make the field required.');
  await refuses('#salary', '2', 'rangeUnderflow', 'A salary of 2 is refused', 'The browser accepts 2. The smallest allowed value is 3.');
  await refuses('#salary', '500', 'rangeOverflow', 'A salary of 500 is refused', 'The browser accepts 500. The largest allowed value is 100.');
  await accepts('#salary', '18', 'A salary of 18 is accepted', 'The browser refuses 18. Check the limits.');

  await refuses('#consent', false, 'valueMissing', 'The consent box must be ticked', 'The form can be sent without consent. Make the checkbox required.');
  await accepts('#consent', true, 'A ticked consent box is accepted');
  t.ok(!/<script/i.test(source(ctx.html)), 'No JavaScript was needed');
}

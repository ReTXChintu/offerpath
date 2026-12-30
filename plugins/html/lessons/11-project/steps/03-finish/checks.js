export default async function check(ctx, t) {
  const group = (await ctx.all('fieldset')).find((g) => /how do you want to work/i.test(g.name));
  t.ok(!!group && group.nameFrom === 'legend', 'The radios\' group is called "How do you want to work?"', 'Put the three radios in a <fieldset> whose <legend> is the question.');
  const radios = await ctx.all('fieldset input[type="radio"]');
  t.ok(radios.length === 3 && new Set(radios.map((r) => r.attrs.name)).size === 1, 'Only one way of working can be chosen', radios.length === 3 ? 'The three radios need the same name, or all of them can be selected.' : 'Keep the three radios, inside their fieldset.');
  t.equal(radios.map((r) => r.name), ['Remote', 'Hybrid', 'Office'], 'Each radio has its label', 'Wrap each radio and its text in a <label>.');

  const consent = await ctx.el('#consent');
  t.ok(!!consent && consent.nameFrom === 'label' && /i agree/i.test(consent.name), 'The consent box is named by its sentence', 'Make the sentence beside the checkbox its <label>.');
  const unticked = (await ctx.validity('#consent', false)) ?? {};
  t.ok(unticked.valueMissing === true, 'The form cannot be sent without consent', 'Make the consent checkbox required.');

  const details = await ctx.el('details');
  const summary = await ctx.el('details > summary:first-child');
  t.ok(!!details && !!summary && /why do we ask/i.test(summary.text), 'The phone question is a <details> with its <summary>', 'Make "Why do we ask for your phone number?" the <summary> of a <details>.');
  const answer = await ctx.el('details > :not(summary)');
  t.ok(!!details && !('open' in details.attrs) && !!answer && /never share/i.test(answer.text) && !answer.visible, 'Its explanation is inside, closed at first', 'Put the explanation inside the <details>, after the summary, and leave the details closed.');

  const buttons = await ctx.all('form button');
  const cancel = buttons.find((b) => b.name === 'Cancel');
  const send = buttons.find((b) => b.name === 'Send application');
  t.ok(!!cancel && lower(cancel.attrs.type) === 'button', '"Cancel" is a button that does not submit', cancel ? 'Without type="button", Cancel would submit the form.' : 'Make Cancel a <button>.');
  t.ok(!!send && lower(send.attrs.type || 'submit') === 'submit', '"Send application" is the submit button', 'Make "Send application" a <button type="submit">.');
  t.ok(buttons.filter((b) => lower(b.attrs.type || 'submit') === 'submit').length === 1, 'Exactly one button submits the form', 'One button, "Send application", should submit. A button without a type submits too.');

  t.ok((await ctx.count('[onclick], [style*="display"]')) === 0, 'No onclick and no inline display: none left', 'Remove every onclick attribute and the inline display: none.');

  // The page as a keyboard and screen reader user meets it.
  const order = await ctx.tabOrder();
  const nameless = order.filter((el) => !el.name);
  t.ok(order.length >= 10 && nameless.length === 0, 'The Tab key reaches every control, and each one has a name', nameless.length ? `The Tab key stops on a <${nameless[0].tag}> that has no name.` : `The Tab key reaches ${order.length} controls. It should reach the link, three fields, the question, three radios, the checkbox and two buttons.`);
}

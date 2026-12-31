export default async function check(ctx, t) {
  const dialog = await ctx.el('dialog');
  if (!t.ok(!!dialog && dialog.id === 'confirm', 'The box is a <dialog id="confirm">', dialog ? `The dialog's id is "${dialog.id}". Call it confirm.` : 'The page has no <dialog> yet.')) return;
  t.ok(!('open' in dialog.attrs) && !dialog.visible, 'It starts closed', 'Remove the open attribute: it would show the dialog as a plain box in the page, without a backdrop or a focus trap.');

  const opener = await ctx.el('#open');
  t.ok(!!opener && opener.attrs.commandfor === 'confirm' && lower(opener.attrs.command) === 'show-modal', 'The button opens it as a modal, without JavaScript', opener && opener.attrs.commandfor ? `The button has commandfor="${opener.attrs.commandfor}" and command="${opener.attrs.command ?? ''}". It needs the dialog's id and the command show-modal.` : 'Give the "Withdraw application" button commandfor (the dialog\'s id) and command="show-modal".');

  const buttons = await ctx.all('dialog form[method="dialog" i] button');
  t.ok(buttons.length === 2, 'Two buttons in a form that closes the dialog', buttons.length ? `The closing form has ${plural(buttons.length, 'button')}.` : 'Put "Keep it" and "Withdraw" in a <form method="dialog"> inside the dialog, as real buttons.');
  t.equal(buttons.map((b) => b.attrs.value ?? ''), ['keep', 'withdraw'], 'Their values are "keep" and "withdraw"', 'The pressed button\'s value becomes dialog.returnValue: give them the values keep and withdraw.');

  // Open it the way a browser shows an open dialog, then ask what a screen reader hears.
  await ctx.setAttr('dialog', 'open', '');
  const shown = await ctx.el('dialog');
  t.ok(shown.role === 'dialog' && /withdraw your application/i.test(shown.name), 'A screen reader announces "Withdraw your application?, dialog"', shown.name ? `The dialog is called "${shown.name}".` : 'The dialog has no name. Point its aria-labelledby at the id of its title.');
  const outline = await ctx.outline();
  t.ok(outline.some((h) => h.level === 2 && /withdraw your application/i.test(h.text)), 'Its title is a level 2 heading', 'Make the title a real <h2>.');
  t.ok((await ctx.count('.modal, div.btn, div.title')) === 0 && (await ctx.count('#open[onclick]')) === 0, 'No div buttons and no onclick left', 'Remove what is left of the old markup: the div box, the div buttons, and the onclick on the opener.');
}

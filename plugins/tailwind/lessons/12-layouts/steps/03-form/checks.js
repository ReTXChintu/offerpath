export default async function check(ctx, t) {
  const at = async (width) => Object.fromEntries(await Promise.all(['form', 'c-first', 'c-last', 'c-email', 'c-send', 'first', 'last', 'email', 'send'].map(async (id) => [id, await ctx.box(`#${id}`, { width })])));
  for (const width of [375, 639]) {
    const b = await at(width);
    t.ok(near(b['c-first'].left, b['c-last'].left) && near(b['c-last'].top - b['c-first'].bottom, 16) && near(b['c-email'].top - b['c-last'].bottom, 16), `One column with 1rem between the rows at ${width} px`, `The second field starts ${round(b['c-last'].top - b['c-first'].bottom)}px under the first.`);
    t.ok(near(b.send.width, b.form.width), `The button fills the row at ${width} px`, `It is ${b.send.width}px of ${b.form.width}px wide.`);
  }
  for (const width of [640, 1280]) {
    const b = await at(width);
    t.ok(near(b['c-first'].top, b['c-last'].top) && near(b['c-last'].left - b['c-first'].right, 16) && near(b['c-first'].width, b['c-last'].width), `Two equal columns, 1rem apart, at ${width} px`, 'First name and last name should be side by side.');
    t.ok(near(b['c-email'].width, b.form.width), `The email field takes both columns at ${width} px`, `Its cell is ${b['c-email'].width}px of ${b.form.width}px wide.`);
    t.ok(b.send.width < 250 && near(b.send.right, b.form.right), `The button is at the right, as wide as its text, at ${width} px`, `It is ${b.send.width}px wide and ends at ${b.send.right}px of ${b.form.right}px.`);
  }
  for (const width of [375, 1280]) {
    const b = await at(width);
    const full = ['first', 'last', 'email'].every((id) => near(b[id].width, b[`c-${id}`].width));
    t.ok(full, `Every field fills its cell at ${width} px`, 'An input has a width of its own until you give it one.');
    const labels = await ctx.boxes('label', { width });
    t.ok([b.first, b.last, b.email].every((f, i) => labels[i].bottom <= f.top + 1), `Labels above the fields at ${width} px`, 'A label is beside its field.');
  }
  await looks(ctx, t, '#email', { 'border-top-width': 1, 'border-top-color': { colour: 'red-700' } }, 'The invalid field has a red-700 border');
  await looks(ctx, t, '#first', { 'border-top-width': 1, 'border-top-color': { colour: 'slate-300' } }, 'The others have a slate-300 border');
  await ctx.setAttr('#email', 'aria-invalid', 'false');
  await ctx.setAttr('#last', 'aria-invalid', 'true');
  const red = isColour(await ctx.style('#last', 'border-top-color'), 'red-700') && isColour(await ctx.style('#email', 'border-top-color'), 'slate-300');
  t.ok(red, 'The border follows aria-invalid', 'When the attribute moves to another field, the red border should move with it.');
}

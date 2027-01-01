export default async function check(ctx, t) {
  for (const width of [375, 1023]) {
    const menu = await ctx.box('#menu', { width });
    const form = await ctx.box('#form', { width });
    t.ok(near(form.top - menu.bottom, 16) && near(menu.left, form.left), `Menu above the form at ${width} px`, `At ${width} px the form should start 16px under the menu.`);
    t.ok((await ctx.el('#toggle', { width })).visible, `The Menu button shows at ${width} px`, `It is hidden at ${width} px.`);
  }
  for (const width of [1024, 1280]) {
    const menu = await ctx.box('#menu', { width });
    const form = await ctx.box('#form', { width });
    t.ok(near(menu.width, 256) && near(menu.top, form.top) && near(form.left - menu.right, 32), `A 16rem menu beside the form at ${width} px`, `At ${width} px the menu is ${menu.width}px wide and the form starts ${round(form.left - menu.right)}px after it.`);
    t.ok(near(form.right, width - 16), `The form takes the rest at ${width} px`, `The form ends at ${form.right}px of ${width}px.`);
    t.ok(!(await ctx.el('#toggle', { width })).visible, `No Menu button at ${width} px`, `It still shows at ${width} px.`);
  }
}

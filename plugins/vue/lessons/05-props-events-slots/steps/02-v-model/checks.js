export default async function check(ctx, t) {
  const { SkillsField } = await ctx.load('SkillsField');
  const events = [];
  const view = await ctx.host('<SkillsField :model-value="skills" @update:model-value="change" />', {
    components: { SkillsField },
    state: { skills: ctx.vue.markRaw(Object.freeze(['React'])), change: () => undefined },
  });
  const listen = (next) => {
    events.push([...next]);
    view.state.skills = ctx.vue.markRaw(Object.freeze([...next]));
  };
  view.state.change = listen;
  await ctx.settle();
  const add = async (text) => {
    await view.type('input', text);
    await view.key('input', 'Enter');
  };
  t.equal(view.texts('li span'), ['React'], 'It shows the parent’s skills');
  await add('  Vue ');
  const changed = ctx.errors();
  t.ok(!changed.length, 'The parent’s array is not changed', `The array belongs to the parent, and was changed in place: ${changed[0]}`);
  t.equal(events, [['React', 'Vue']], 'Enter gives the parent a new array with the skill, trimmed');
  t.equal([view.texts('li span'), view.value('input')], [['React', 'Vue'], ''], 'The page shows it, and the field is empty');
  await add('   ');
  await add('vue');
  t.equal(events.length, 1, 'An empty text or a known skill adds nothing', `There are ${events.length} events now, the last one with ${JSON.stringify(events.at(-1))}.`);
  await view.click(view.all('li button')[0]);
  t.equal([events.at(-1), view.texts('li span')], [['Vue'], ['Vue']], 'The button removes its skill, with a new array again');
}

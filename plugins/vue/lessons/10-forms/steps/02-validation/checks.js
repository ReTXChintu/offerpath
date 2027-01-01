export default async function check(ctx, t) {
  const { ProfileForm } = await ctx.load('ProfileForm');
  const saved = [];
  const view = await ctx.render(ProfileForm, { on: { save: (p) => saved.push(JSON.parse(JSON.stringify(p))) } });
  const errors = () => ['name', 'years', 'skills'].map((f) => view.text(`.${f}-error`)).filter(Boolean);
  const box = (value) => view.el(`input[value="${value}"]`);
  t.equal(errors(), [], 'At first it complains about nothing');
  await view.type('.name', 'A');
  t.equal(errors(), [], 'Not while the first word is being typed');
  await view.blur('.name');
  t.equal(errors(), ['Enter your name'], 'After the name was left too short, it says so', `Shown: ${JSON.stringify(errors())}.`);
  await view.type('.name', '  Asha ');
  t.equal(errors(), [], 'The error goes as soon as the name is right');
  await view.type('.name', '  B  ');
  t.equal(errors(), ['Enter your name'], 'Spaces don’t count');
  await view.submit();
  t.equal(errors(), ['Enter your name', 'Enter years from 0 to 50', 'Choose a skill'], 'A submit shows every error');
  t.equal(saved, [], 'And saves nothing', `It emitted save with ${JSON.stringify(saved[0])}.`);
  await view.type('.name', '  Asha ');
  await view.type(box('React'), true);
  await view.type(box('Vue'), true);
  await view.type(box('React'), false);
  for (const wrong of ['-1', '51', '2.5', 'many']) {
    await view.type('.years', wrong);
    t.equal(errors(), ['Enter years from 0 to 50'], `${wrong} years are refused`);
  }
  await view.type('.years', '0');
  t.equal(errors(), [], '0 years are fine');
  await view.type('.years', '3');
  await view.submit();
  t.equal(saved, [{ name: 'Asha', years: 3, skills: ['Vue'] }], 'A valid submit saves the trimmed name, a number and the skills');
}

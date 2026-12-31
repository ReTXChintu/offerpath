export default async function check(ctx, t) {
  const { ApplyForm } = await ctx.load('ApplyForm');
  const got = [];
  const view = await ctx.render(ApplyForm, { on: { applied: (v) => got.push(v) } });
  t.equal(view.el('.years').value, '0', 'Years starts at 0');
  await view.type('.email', 'a');
  t.ok(!view.el('.error'), 'No message while the first letters are typed', `It already says "${view.text('.error')}".`);
  await view.blur('.email');
  t.equal(view.text('.error'), 'This is not an email address', 'After leaving the field a wrong address is reported');
  await view.type('.email', 'asha@example.com');
  t.ok(!view.el('.error'), 'A valid address clears the message', `It still says "${view.text('.error')}".`);
  await view.type('.years', '3');
  await view.submit();
  t.equal(got, [{ email: 'asha@example.com', years: 3 }], 'A valid form emits the applicant', got.length ? `It emitted ${JSON.stringify(got[0])}.` : 'Nothing was emitted.');
  await view.type('.years', '-1');
  await view.submit();
  t.equal(got.length, 1, 'With −1 years nothing is emitted');
  ctx.reset();
  const empty = [];
  const second = await ctx.render(ApplyForm, { on: { applied: (v) => empty.push(v) } });
  t.ok(!second.el('.error'), 'A fresh form shows no error');
  await second.submit();
  t.equal([second.text('.error'), empty.length], ['Enter your email', 0], 'Submitting an empty form shows the message and emits nothing');
}

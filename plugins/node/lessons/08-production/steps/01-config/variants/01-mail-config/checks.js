function tryLoad(mod, env) {
  try {
    return { value: mod.loadMailConfig(env) };
  } catch (error) {
    return { error };
  }
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['loadMailConfig']);
  if (!mod) return;
  const good = tryLoad(mod, { SMTP_HOST: 'smtp.example.com', SMTP_PORT: '465', SMTP_SECURE: 'true', MAIL_FROM: 'jobs@example.com' });
  if (good.error) return t.fail('A good environment loads', `It threw: ${good.error.message}`);
  t.equal({ ...good.value }, { host: 'smtp.example.com', port: 465, secure: true, from: 'jobs@example.com' }, 'A good environment gives typed values');
  t.ok(Object.isFrozen(good.value), 'The config is frozen', 'Freeze the config object.');
  const defaults = tryLoad(mod, { SMTP_HOST: 'smtp.example.com', MAIL_FROM: 'a@b.c', SMTP_SECURE: 'false' });
  t.equal(defaults.value && { port: defaults.value.port, secure: defaults.value.secure }, { port: 587, secure: false }, "Defaults: port 587; SMTP_SECURE='false' is false");
  const many = tryLoad(mod, { SMTP_PORT: 'x', MAIL_FROM: 'nobody' });
  const msg = many.error?.message ?? '';
  t.ok(/^Invalid config:/.test(msg) && ['SMTP_HOST', 'SMTP_PORT', 'MAIL_FROM'].every((k) => msg.includes(k)), 'One error names every bad variable',
    many.error ? `The message was "${msg}". Collect every problem, then throw once.` : 'It did not throw for a bad environment.');
}

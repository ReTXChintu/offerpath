export default async function check(ctx, t) {
  const rules = mine(await ctx.rules());
  const spinner = rulesFor(rules.filter((r) => !r.media.length), '.spinner')[0];
  const name = spinner?.declarations['animation-name'] ?? 'none';
  t.ok(name !== 'none', 'The spinner runs an animation', 'The .spinner rule has no animation yet.');

  const frames = (await ctx.keyframes()).find((k) => k.name === name);
  t.ok(!!frames, name === 'none' ? 'The animation has keyframes' : `@keyframes ${name} exists`, name === 'none' ? 'Define @keyframes and name them in the spinner\'s animation.' : `The spinner's animation is called "${name}", but no @keyframes has that name.`);
  const turns = !!frames && frames.steps.some((s) => /rotate\(\s*(360deg|1turn)\s*\)/.test(s.declarations.transform ?? ''));
  t.ok(turns, 'The keyframes rotate one full turn', frames ? 'A step of the keyframes should set transform to a rotation of 360deg.' : '');

  const run = spinner?.declarations ?? {};
  t.ok(run['animation-duration'] === '0.8s' || run['animation-duration'] === '800ms', 'One turn takes 0.8 seconds', `The duration is "${run['animation-duration'] ?? ''}".`);
  t.ok(run['animation-timing-function'] === 'linear', 'The speed is constant (linear)', `The timing function is "${run['animation-timing-function'] ?? ''}". With anything but linear, a spinner slows down and speeds up at every turn.`);
  t.ok(run['animation-iteration-count'] === 'infinite', 'It runs forever', `The iteration count is "${run['animation-iteration-count'] ?? ''}".`);
}

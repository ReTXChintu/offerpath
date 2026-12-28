// The server HTML must hold placeholders, not browser-only values.
export default async function check(ctx, t) {
  ctx.has('app/exercises/23-hydration/Widgets.tsx', [
    [/useEffect\s*\(/, 'It sets the values in useEffect (browser only)', 'Set the time and the random number inside useEffect.'],
    [/useState\s*(<[^>]*>)?\s*\(\s*null\s*\)/, 'The state starts as null (the same on server and client)', 'Start the state with null, so the first render matches the server.'],
  ]);
  const r = await ctx.get('/exercises/23-hydration');
  if (ctx.down(r)) return;
  t.ok(r.status === 200, 'The page answers 200', `Got ${r.status}. Look at the dev server output below.`);
  const clock = ctx.testid(r.html, 'clock');
  const lucky = ctx.testid(r.html, 'lucky');
  t.equal(clock, '--:--:--', 'The server HTML shows "--:--:--" for the clock', clock && /\d/.test(clock) ? `The server rendered the time ${JSON.stringify(clock)}: the browser will render another one. Show the placeholder until mounted.` : `The clock shows ${JSON.stringify(clock)}.`);
  t.equal(lucky, '?', 'The server HTML shows "?" for the lucky number', lucky && /\d/.test(lucky) ? `The server rendered ${lucky}: Math.random() gives the browser another number. Show "?" until mounted.` : `The lucky number shows ${JSON.stringify(lucky)}.`);
}

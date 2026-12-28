// server-only, a NEXT_PUBLIC_ variable on the client, a secret kept on the server.
export default async function check(ctx, t) {
  ctx.has('app/exercises/22-env/secret.ts', [
    [/^\s*import\s+["']server-only["']/, 'secret.ts starts with import "server-only"', 'Add the server-only import as the first line.'],
  ]);
  ctx.has('app/exercises/22-env/AppName.tsx', [
    [/process\.env\.NEXT_PUBLIC_APP_NAME/, 'AppName reads process.env.NEXT_PUBLIC_APP_NAME', 'Only NEXT_PUBLIC_ variables reach the browser: render that one.'],
    [/SECRET_API_KEY/, 'AppName never touches the secret', 'A Client Component must not read SECRET_API_KEY.', true],
  ]);
  const r = await ctx.get('/exercises/22-env');
  if (ctx.down(r)) return;
  t.ok(r.status === 200, 'The page answers 200', `Got ${r.status}. Look at the dev server output below.`);
  t.equal(ctx.testid(r.html, 'app-name'), 'Next Playground', 'It shows NEXT_PUBLIC_APP_NAME ("Next Playground")', `The app name shows ${JSON.stringify(ctx.testid(r.html, 'app-name'))}.`);
  t.equal(ctx.testid(r.html, 'key-status'), 'Key loaded: yes', 'It shows "Key loaded: yes"', `The status shows ${JSON.stringify(ctx.testid(r.html, 'key-status'))}. Call hasSecretKey() and render yes or no.`);
  t.ok(!r.text.includes('demo-key-not-real'), 'The secret value is not in the response', 'Never render process.env.SECRET_API_KEY.');
}

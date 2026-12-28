export const main = '.dockerignore';

const OUT = {
  'node_modules is left out': ['node_modules/express/index.js', 'node_modules/.bin/tsc'],
  '.git is left out': ['.git/HEAD', '.git/objects/ab/cdef'],
  'Every .env file is left out': ['.env', '.env.local', '.env.production'],
  '.log files in any folder are left out': ['npm-debug.log', 'src/debug.log'],
  'coverage and dist are left out': ['coverage/lcov.info', 'dist/server.js'],
};
const KEEP = ['package.json', 'package-lock.json', 'Dockerfile', 'src/server.js', 'src/routes.js', 'src/db/pool.js'];

export default async function check(ctx, t) {
  const ig = ctx.dockerignore();
  if (!ig) return;
  for (const [label, files] of Object.entries(OUT)) {
    const sent = files.filter((f) => !ig.ignored(f));
    t.ok(!sent.length, label, `${sent.join(' and ')} would still be sent to the builder.${
      sent.includes('src/debug.log') && !sent.includes('npm-debug.log') ? ' A star does not cross folders: start the pattern with two stars and a slash.' : ''}${
      sent.some((f) => f.startsWith('.env.')) && !sent.includes('.env') ? ' A pattern for .env alone does not cover .env.local: use a star.' : ''}`);
  }
  const example = ig.why('.env.example');
  t.ok(!ig.ignored('.env.example'), '.env.example is kept',
    `.env.example is left out by "${example?.text}"${ctx.at(example?.line)}. Add an exception with ! below that line: the example file holds no secrets and documents the settings.`);
  const lost = KEEP.filter((f) => ig.ignored(f));
  t.ok(!lost.length, 'The app files are still sent',
    lost.map((f) => `${f} is left out by "${ig.why(f).text}"${ctx.at(ig.why(f).line)}`).join('; ') + '. The build needs it.');
  const all = [...Object.values(OUT).flat(), '.env.example', ...KEEP];
  ctx.log(`Sent to the builder: ${ig.context(all).join(', ')}`);
}

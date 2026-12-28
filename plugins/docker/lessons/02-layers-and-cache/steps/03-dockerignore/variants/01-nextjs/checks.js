export const main = '.dockerignore';

const OUT = {
  'Build output is left out': ['.next/cache/webpack/x.pack', '.next/server/app/page.js', 'out/index.html'],
  'node_modules and .git are left out': ['node_modules/react/index.js', '.git/HEAD'],
  'Local env files are left out': ['.env.local', '.env.development.local'],
  '.DS_Store files in any folder are left out': ['.DS_Store', 'public/images/.DS_Store'],
};
const KEEP = ['package.json', 'package-lock.json', 'next.config.ts', 'app/page.tsx', 'public/logo.svg', '.env.production', '.env.example'];

export default async function check(ctx, t) {
  const ig = ctx.dockerignore();
  if (!ig) return;
  for (const [label, files] of Object.entries(OUT)) {
    const sent = files.filter((f) => !ig.ignored(f));
    t.ok(!sent.length, label, `${sent.join(' and ')} would still be sent to the builder.`);
  }
  for (const f of KEEP) {
    const by = ig.why(f);
    t.ok(!ig.ignored(f), `${f} is sent`, `${f} is left out by "${by?.text}"${ctx.at(by?.line)}, but the build needs it.`);
  }
}

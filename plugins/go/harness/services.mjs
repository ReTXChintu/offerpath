// Started once per helper, before the first check: compiles the check library
// (harness/go/lab) for both builds of the standard library, about a second in
// all, and so also lets the virus scanner read the compiler once. The run
// folder is emptied when the helper starts, so this is never out of date.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { compile, findGo, goEnv, importcfg, libraryFiles, NO_PACK } from './toolchain.mjs';
import { MODES } from './version.mjs';

export async function start({ root, content }) {
  const go = findGo(root);
  if (!go) throw new Error(NO_PACK);
  const dir = join(root, 'runs', 'go-lab');
  const lab = {};
  for (const mode of MODES) {
    const cwd = join(dir, mode);
    mkdirSync(cwd, { recursive: true });
    copyFileSync(join(content, 'harness', 'go', 'lab', 'lab.go'), join(cwd, 'lab.go'));
    writeFileSync(join(cwd, 'importcfg'), importcfg(libraryFiles(go, mode)));
    const out = join(cwd, 'lab.a');
    const r = await compile(go, { cwd, env: goEnv(join(dir, 'tmp')), name: 'lab', files: ['lab.go'], cfg: 'importcfg', out, race: mode === 'race', trim: 'lab' });
    if (r.code !== 0) throw new Error(`The lab’s check library did not compile (${mode}): ${r.error ?? (r.stdout + r.stderr).slice(0, 2000)}`);
    lab[mode] = out;
  }
  return { lab };
}

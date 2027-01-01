// Started once per helper, before the first check: compiles the check library
// (harness/go/) for both builds of the standard library, one or two seconds in
// all, and so also lets the virus scanner read the compiler once. The run
// folder is emptied when the helper starts, so this is never out of date.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { compile, findGo, goEnv, importcfg, libraryFiles, NO_PACK } from './toolchain.mjs';
import { MODES } from './version.mjs';

/** The check library's packages, in the order they import each other. */
const LIBRARIES = ['lab', 'labtest', 'labhttp'];

export async function start({ root, content }) {
  const go = findGo(root);
  if (!go) throw new Error(NO_PACK);
  const dir = join(root, 'runs', 'go-lab');
  const lab = {};
  for (const mode of MODES) {
    lab[mode] = {};
    const cwd = join(dir, mode);
    mkdirSync(cwd, { recursive: true });
    for (const name of LIBRARIES) {
      copyFileSync(join(content, 'harness', 'go', name, `${name}.go`), join(cwd, `${name}.go`));
      writeFileSync(join(cwd, 'importcfg'), importcfg(libraryFiles(go, mode, lab[mode])));
      const out = join(cwd, `${name}.a`);
      const r = await compile(go, { cwd, env: goEnv(join(dir, 'tmp')), name, files: [`${name}.go`], cfg: 'importcfg', out, race: mode === 'race', trim: name });
      if (r.code !== 0) throw new Error(`The lab’s check library did not compile (${name}, ${mode}): ${r.error ?? (r.stdout + r.stderr).slice(0, 2000)}`);
      lab[mode][name] = out;
    }
  }
  return { lab };
}

// Tests for the NestJS plugin's harness: the compiler (compile.mjs), and real
// checks through the real Node helper and pack, as the desktop runs them:
//
//   node scripts/playgrounds/build-packs.mjs nestjs --install
//   node --test plugins/nestjs/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.)
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

import { splitFiles } from '../harness/compile.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');

/** The pinned Node build-packs.mjs downloaded, else this one. */
function pinnedNode() {
  const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
  const platform = `${process.platform}-${process.arch}`;
  const build = pin.builds[platform];
  const bin =
    build &&
    join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, build.binary);
  return bin && existsSync(bin) ? bin : process.execPath;
}

const APP = `import { Controller, Get, Injectable, Module } from '@nestjs/common';

@Injectable()
export class Names {
  first() {
    return 'Asha';
  }
}

@Controller('name')
export class NameController {
  constructor(private readonly names: Names) {}

  @Get()
  name() {
    return { name: this.names.first() };
  }
}

@Module({ controllers: [NameController], providers: [Names] })
export class AppModule {}
`;
const CHECKS = `export default async function check(ctx, t) {
  const { AppModule } = ctx.load('AppModule');
  const { http } = await ctx.app(AppModule);
  t.equal((await http.get('/name')).body, { name: 'Asha' }, 'GET /name');
}`;

describe('files in one buffer', () => {
  it('is main.ts without markers', () => {
    assert.deepEqual(splitFiles('a\nb'), [{ name: 'main.ts', text: 'a\nb' }]);
  });
  it('keeps the buffer’s line numbers in every file', () => {
    const files = splitFiles('// ==== file: a.ts ====\nA\n// ==== file: b.ts ====\nB');
    assert.deepEqual(
      files.map((f) => [f.name, f.text.split('\n').findIndex(Boolean) + 1]),
      [
        ['a.ts', 2],
        ['b.ts', 4],
      ],
    );
  });
});

describe('checks through the Node helper', () => {
  let helper;
  before(async () => {
    assert.ok(
      existsSync(join(root, 'node_modules', '@nestjs')),
      'Run: node scripts/playgrounds/build-packs.mjs nestjs --install',
    );
    helper = await startHelper({ node: pinnedNode(), roots: [root] });
  });
  after(() => helper?.stop());

  const run = (code, checks = CHECKS, timeoutMs = 20_000) =>
    helper.run({
      root,
      content: root,
      harness: 'harness/index.mjs',
      timeoutMs,
      memoryMb: 384,
      setupTimeoutMs: 120_000,
      step: { id: 's', key: 'l/s', checks, extra: {} },
      code,
    });
  const red = (r) => r.checks.find((c) => !c.ok);

  it('injects by type, answers over HTTP and shows the answer', async () => {
    const r = await run(APP);
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    assert.deepEqual(r.output[0], {
      type: 'json',
      title: 'GET /name',
      status: 200,
      value: { name: 'Asha' },
    });
  });

  it('says what Nest could not inject', async () => {
    const r = await run(APP.replace(', providers: [Names]', ''));
    assert.equal(red(r).label, 'Nest starts your app');
    assert.match(red(r).message, /can't resolve dependencies of the NameController.*Names at index \[0\]/);
  });

  it('puts a syntax error on the learner’s line', async () => {
    const r = await run(APP.replace("return 'Asha';", "return 'Asha' +;"));
    assert.equal(red(r).label, 'Your code loads');
    assert.match(red(r).message, /syntax error on line 6: Expression expected/);
  });

  it('also one that only Node finds', async () => {
    const r = await run(APP.replace("return 'Asha';", "await null;\n    return 'Asha';"));
    assert.match(red(r).message, /syntax error on line 6: await is only valid/);
  });

  it('names the line of an error at run time, in the right file of the buffer', async () => {
    const two = `// ==== file: names.ts ====\nexport const first = () => undefined!.x;\n// ==== file: app.ts ====\nimport { first } from './names';\n${APP.replace("return 'Asha';", 'return first();')}`;
    const r = await run(
      two,
      `export default async (ctx, t) => { const { Names } = ctx.load('Names'); new Names().first(); }`,
    );
    assert.match(red(r).message, /TypeError.*\(your code, line 2\)/);
  });

  it('says which export is missing', async () => {
    const r = await run(APP.replace('export class AppModule', 'class AppModule'));
    assert.match(red(r).message, /need AppModule/);
  });

  it('gives up on a route that never answers', async () => {
    const r = await run(APP.replace('return { name: this.names.first() };', 'return new Promise(() => {});'));
    assert.match(red(r).message, /No answer to GET \/name after 2\.5 seconds/);
  });

  it('reports a crash after the answer', async () => {
    const r = await run(
      APP.replace("return 'Asha';", "setTimeout(() => { throw new Error('later'); }, 1);\n    return 'Asha';"),
      CHECKS.replace(/\}$/, '  await ctx.sleep(50);\n}'),
    );
    assert.equal(red(r).label, 'Nothing crashed');
    assert.match(red(r).message, /later \(your code, line 6\)/);
  });

  it('does not let the code end the process', async () => {
    const r = await run(APP.replace("return 'Asha';", "process.exit(1);\n    return 'Asha';"));
    assert.equal(r.passed, false);
    assert.equal(r.checks[0].label, 'GET /name');
  });

  it('stops an endless loop', async () => {
    const r = await run('while (true) {}', CHECKS, 3000);
    assert.equal(r.stopped, true);
  });

  it('plants a mistake in a given file, and says so when its place is gone', async () => {
    const code = `// ==== file: app.ts ====\n${APP}`;
    const checks = `export default async function check(ctx, t) {
      const { Names } = ctx.loadMutant({ file: 'app.ts', find: "'Asha'", replace: "'Ravi'" }, 'Names');
      t.equal(new Names().first(), 'Ravi', 'planted');
    }`;
    assert.equal((await run(code, checks)).passed, true);
    const gone = await run(code.replace("'Asha'", "'Meera'"), checks);
    assert.equal(red(gone).label, 'app.ts is as it was given');
  });
});

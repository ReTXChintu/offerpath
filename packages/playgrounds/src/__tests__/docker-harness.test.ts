import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

// The Docker plugin's harness is plain JS that ships inside the plugin
// (plugins/docker/harness/). Its parsers need nothing; the YAML and schema
// tests need the plugin's dependency pack (yaml, ajv and the schemas):
// node scripts/playgrounds/build-packs.mjs docker --install. Without it they are skipped.
const here = fileURLToPath(new URL('.', import.meta.url));
const ROOT = resolve(here, '../../../../plugins/docker');
const PACK =
  existsSync(join(ROOT, 'node_modules', 'yaml')) &&
  existsSync(join(ROOT, 'pack-data', 'schemas', 'compose-spec.json'));
const T = 15_000;

/* eslint-disable @typescript-eslint/no-explicit-any -- the harness is untyped JS */
type Mod = Record<string, any>;
const load = (name: string): Promise<Mod> =>
  import(pathToFileURL(join(ROOT, 'harness', name)).href);
let df: Mod;
let ignore: Mod;
let harness: Mod;
let rules: Mod;
let yamlTools: Mod;

beforeAll(async () => {
  df = await load('dockerfile.mjs');
  ignore = await load('dockerignore.mjs');
  harness = await load('index.mjs');
  rules = await load('rules.mjs');
  yamlTools = await load('yaml-tools.mjs');
});

const cmds = (d: Mod) => d.instructions.map((i: Mod) => `${i.line}:${i.cmd}`);

describe('Dockerfile parser', () => {
  it(
    'skips comments, joins continuations (also across a comment line) and keeps line numbers',
    () => {
      const d = df.parseDockerfile(
        [
          '# a comment',
          'FROM node:22-alpine',
          '',
          'RUN apk add \\',
          '    # inside',
          '    tini \\',
          '    curl',
          'CMD ["node"]',
        ].join('\n'),
      );
      expect(d.errors).toEqual([]);
      expect(cmds(d)).toEqual(['2:FROM', '4:RUN', '8:CMD']);
      expect(d.instructions[1].endLine).toBe(7);
      expect(d.instructions[1].shell.replace(/\s+/g, ' ')).toBe('apk add tini curl');
    },
    T,
  );

  it(
    'reads parser directives only at the very top, and the backtick escape',
    () => {
      const d = df.parseDockerfile(
        '# syntax=docker/dockerfile:1\n# escape=`\nFROM mcr.microsoft.com/windows\nRUN dir `\n  c:\\\nCMD x',
      );
      expect(d.directives).toEqual({ syntax: 'docker/dockerfile:1', escape: '`' });
      expect(cmds(d)).toEqual(['3:FROM', '4:RUN', '6:CMD']);
      expect(d.instructions[1].shell).toContain('c:\\');
      // After a comment, a directive is only a comment.
      expect(
        df.parseDockerfile('# hello\n# syntax=docker/dockerfile:1\nFROM a:1').directives,
      ).toEqual({});
      expect(df.parseDockerfile('# syntax=a\n# syntax=b\nFROM a:1').errors[0].message).toMatch(
        /appears twice/,
      );
    },
    T,
  );

  it(
    'tells exec form from shell form, and spots exec form that is not JSON',
    () => {
      const d = df.parseDockerfile(
        `FROM a:1\nCMD ["node", "server.js"]\nENTRYPOINT ['node']\nRUN [1, 2]\nRUN npm ci`,
      );
      const [, cmd, ep, json, run] = d.instructions;
      expect(cmd).toMatchObject({ form: 'exec', json: ['node', 'server.js'] });
      expect(ep).toMatchObject({ form: 'shell', looksJson: true });
      expect(json).toMatchObject({ form: 'shell', looksJson: true });
      expect(run).toMatchObject({ form: 'shell', shell: 'npm ci' });
      expect(run.looksJson).toBeUndefined();
    },
    T,
  );

  it(
    'finds stages, COPY --from by name, index or image, and flags',
    () => {
      const d = df.parseDockerfile(
        [
          'ARG V=22',
          'FROM node:${V}-alpine AS Build',
          'WORKDIR /app',
          'FROM build AS test',
          'FROM --platform=linux/amd64 node:22-alpine',
          'WORKDIR /srv',
          'COPY --from=build --chown=node:node /app/dist ./dist',
          'COPY --from=0 /a /b',
          'COPY --from=nginx:1.27 /etc/nginx/nginx.conf /etc/',
        ].join('\n'),
      );
      expect(d.errors).toEqual([]);
      expect(d.globalArgs).toHaveLength(1);
      expect(d.stages.map((s: Mod) => [s.name, s.image])).toEqual([
        ['build', 'node:${V}-alpine'],
        ['test', 'build'],
        [null, 'node:22-alpine'],
      ]);
      expect(d.stages[1].fromStage).toBe(0);
      expect(df.flag(d.stages[2].from, 'platform')).toBe('linux/amd64');
      const [dist, byIndex, external] = df.all(d.stages[2], 'COPY');
      expect(dist).toMatchObject({ fromStage: 0, sources: ['/app/dist'], dest: './dist' });
      expect(df.flag(dist, 'chown')).toBe('node:node');
      expect(df.destOf(d.stages[2], dist)).toBe('/srv/dist');
      expect(byIndex.fromStage).toBe(0);
      expect(external.fromImage).toBe('nginx:1.27');
      expect(df.copiesFrom(d.stages[2]).map((c: Mod) => c.dest)).toEqual([
        '/srv/dist',
        '/b',
        '/etc',
      ]);
    },
    T,
  );

  it(
    'refuses COPY --from of the same or a later stage',
    () => {
      const later = df.parseDockerfile('FROM a:1 AS one\nCOPY --from=two /x /y\nFROM b:1 AS two');
      expect(later.errors[0]).toMatchObject({
        line: 2,
        message: expect.stringMatching(/earlier stage/),
      });
      const self = df.parseDockerfile('FROM a:1 AS one\nCOPY --from=0 /x /y');
      expect(self.errors[0].message).toMatch(/earlier stage/);
      // A name that is no stage is an image.
      expect(
        df.parseDockerfile('FROM a:1\nCOPY --from=busybox:1.37 /bin/wget /usr/bin/').errors,
      ).toEqual([]);
    },
    T,
  );

  it(
    'parses RUN --mount flags',
    () => {
      const d = df.parseDockerfile(
        'FROM a:1\nRUN --mount=type=cache,target=/root/.npm --mount=type=secret,id=npmrc,target=/root/.npmrc npm ci',
      );
      const run = d.instructions[1];
      expect(run.mounts).toEqual([
        { type: 'cache', target: '/root/.npm' },
        { type: 'secret', id: 'npmrc', target: '/root/.npmrc' },
      ]);
      expect(run.shell).toBe('npm ci');
      expect(df.parseMount('target=/x')).toEqual({ type: 'bind', target: '/x' });
    },
    T,
  );

  it(
    'recognises heredocs: plain, <<- with tabs, quoted, several, and unclosed',
    () => {
      const d = df.parseDockerfile(
        [
          'FROM a:1',
          'RUN <<EOF',
          'echo one',
          'echo two',
          'EOF',
          'RUN <<-"END"',
          '\techo tab',
          '\tEND',
          'COPY <<A <<B /etc/',
          'a body',
          'A',
          'b body',
          'B',
          'CMD x',
        ].join('\n'),
      );
      expect(d.errors).toEqual([]);
      expect(cmds(d)).toEqual(['1:FROM', '2:RUN', '6:RUN', '9:COPY', '14:CMD']);
      expect(d.instructions[1].heredocs).toEqual([
        { name: 'EOF', body: 'echo one\necho two', quoted: false },
      ]);
      expect(d.instructions[2].heredocs[0]).toEqual({
        name: 'END',
        body: 'echo tab',
        quoted: true,
      });
      expect(d.instructions[3].heredocs.map((h: Mod) => h.body)).toEqual(['a body', 'b body']);
      expect(d.instructions[3].dest).toBe('/etc/');
      expect(df.commandText(d.instructions[1])).toContain('echo two');
      const open = df.parseDockerfile('FROM a:1\nRUN <<EOF\necho never closed');
      expect(open.errors[0].message).toMatch(/never closed/);
    },
    T,
  );

  it(
    'reports unknown instructions, instructions before FROM and a missing FROM',
    () => {
      expect(df.parseDockerfile('FROM a:1\nCOPPY . .').errors[0]).toEqual({
        line: 2,
        message: 'Unknown instruction "COPPY". Did you mean COPY?',
      });
      expect(df.parseDockerfile('RUN x\nFROM a:1').errors[0].message).toMatch(/before FROM/);
      expect(df.parseDockerfile('ARG X=1\nFROM a:1').errors).toEqual([]);
      expect(df.parseDockerfile('# only\n').instructions).toEqual([]);
      expect(df.parseDockerfile('ARG X=1').errors[0].message).toMatch(/no FROM/);
    },
    T,
  );

  it(
    'reads ENV, ARG, EXPOSE, USER and HEALTHCHECK',
    () => {
      const d = df.parseDockerfile(
        [
          'FROM a:1',
          'ENV A=1 B="two words" C=x\\ y',
          'ENV OLD value with spaces',
          'ARG NODE_ENV=production TOKEN',
          'EXPOSE 3000 9229/tcp',
          'USER node:node',
          'HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/health || exit 1',
          'HEALTHCHECK NONE',
        ].join('\n'),
      );
      const [, env, old, arg, expose, user, hc, none] = d.instructions;
      expect(env.pairs.map((p: Mod) => [p.key, p.value])).toEqual([
        ['A', '1'],
        ['B', 'two words'],
        ['C', 'x y'],
      ]);
      expect(old.pairs).toEqual([{ key: 'OLD', value: 'value with spaces', legacy: true }]);
      expect(arg.pairs).toEqual([
        { key: 'NODE_ENV', value: 'production' },
        { key: 'TOKEN', value: null },
      ]);
      expect(expose.ports).toEqual(['3000', '9229/tcp']);
      expect(user.value).toBe('node:node');
      expect(hc.options).toEqual({ interval: '30s', timeout: '3s' });
      expect(hc.healthcheck).toMatchObject({ none: false, form: 'shell' });
      expect(df.commandText(hc)).toMatch(/^wget .* \|\| exit 1$/);
      expect(none.healthcheck).toEqual({ none: true });
      expect(df.envOf(d.stages[0])).toMatchObject({ A: '1', OLD: 'value with spaces' });
      expect(df.runtimeUser(d)).toBe('node:node');
      expect(df.isRoot('0:0')).toBe(true);
    },
    T,
  );

  it(
    'shifts line numbers by lineOffset, and parses image references',
    () => {
      const d = df.parseDockerfile('FROM a:1\nCOPPY x y', { lineOffset: 10 });
      expect(d.instructions[0].line).toBe(11);
      expect(d.errors[0].line).toBe(12);
      expect(df.parseImage('ghcr.io/me/api:1.2@sha256:abc')).toMatchObject({
        repo: 'ghcr.io/me/api',
        tag: '1.2',
        digest: 'sha256:abc',
        name: 'api',
      });
      expect(df.parseImage('localhost:5000/api')).toMatchObject({
        repo: 'localhost:5000/api',
        tag: null,
      });
      expect(df.floatingTag(df.parseImage('node'))).toBe(true);
      expect(df.floatingTag(df.parseImage('node:latest'))).toBe(true);
      expect(df.floatingTag(df.parseImage('node:22-alpine'))).toBe(false);
    },
    T,
  );
});

describe('.dockerignore matcher', () => {
  it(
    'leaves out a folder and everything under it',
    () => {
      const ig = ignore.dockerignore('node_modules\n.git/');
      expect(ig.ignored('node_modules/express/index.js')).toBe(true);
      expect(ig.ignored('.git/objects/ab/cd')).toBe(true);
      expect(ig.ignored('src/node_modules.md')).toBe(false);
      // Only the top-level folder: a pattern is anchored at the context root.
      expect(ig.ignored('packages/a/node_modules/x.js')).toBe(false);
    },
    T,
  );

  it(
    '* stays in one folder, ** crosses folders',
    () => {
      const root = ignore.dockerignore('*.log');
      expect(root.ignored('npm-debug.log')).toBe(true);
      expect(root.ignored('src/debug.log')).toBe(false);
      const any = ignore.dockerignore('**/*.log\n**/.DS_Store\nsrc/**/*.snap');
      expect(any.ignored('npm-debug.log')).toBe(true);
      expect(any.ignored('src/a/b/debug.log')).toBe(true);
      expect(any.ignored('public/img/.DS_Store')).toBe(true);
      expect(any.ignored('src/x.snap')).toBe(true);
      expect(any.ignored('src/a/b/x.snap')).toBe(true);
    },
    T,
  );

  it(
    'the last matching pattern wins, so an exception must come after',
    () => {
      const good = ignore.dockerignore('# env files\n.env*\n!.env.example');
      expect(good.ignored('.env')).toBe(true);
      expect(good.ignored('.env.production')).toBe(true);
      expect(good.ignored('.env.example')).toBe(false);
      const bad = ignore.dockerignore('!.env.example\n.env*');
      expect(bad.ignored('.env.example')).toBe(true);
      expect(bad.why('.env.example')).toMatchObject({ text: '.env*', line: 2 });
    },
    T,
  );

  it(
    'cleans patterns and supports ? and classes',
    () => {
      const ig = ignore.dockerignore('/dist/\n./coverage\nlog?.txt\n[ab].js', { lineOffset: 4 });
      expect(ig.ignored('dist/main.js')).toBe(true);
      expect(ig.ignored('coverage/lcov.info')).toBe(true);
      expect(ig.ignored('log1.txt')).toBe(true);
      expect(ig.ignored('log12.txt')).toBe(false);
      expect(ig.ignored('a.js')).toBe(true);
      expect(ig.ignored('c.js')).toBe(false);
      expect(ig.patterns[0].line).toBe(5);
      expect(ig.context(['dist/a', 'src/b', 'a.js'])).toEqual(['src/b']);
    },
    T,
  );
});

describe('the harness', () => {
  it(
    'splits the buffer into files with their editor offsets',
    () => {
      expect(harness.splitFiles('FROM a:1\n# ==== file: .dockerignore ====\nnode_modules')).toEqual(
        {
          Dockerfile: { text: 'FROM a:1', offset: 0 },
          '.dockerignore': { text: 'node_modules', offset: 2 },
        },
      );
      expect(
        harness.splitFiles('// ==== file: ./compose.yaml ====\nservices: {}\n', 'Dockerfile'),
      ).toEqual({
        'compose.yaml': { text: 'services: {}\n', offset: 1 },
      });
      expect(Object.keys(harness.splitFiles('', 'ci.yml'))).toEqual(['ci.yml']);
    },
    T,
  );

  it(
    'runs a step’s checks.js and reports buffer lines',
    async () => {
      const workDir = mkdtempSync(join(tmpdir(), 'op-docker-'));
      try {
        const checks = `export default async function check(ctx, t) {
        const d = ctx.dockerfile();
        if (!d) return;
        t.ok(ctx.df.finalStage(d).name === 'build', 'Named', 'Name it');
        const ig = ctx.dockerignore();
        t.ok(ig && ig.ignored('node_modules/x'), 'Ignored');
        ctx.log('hello');
      }`;
        const run = (code: string) =>
          harness.check({ step: { checks }, code, workDir, root: ROOT });
        const good = await run(
          'FROM a:1 AS build\n# ==== file: .dockerignore ====\nnode_modules\n',
        );
        expect(good.checks.map((c: Mod) => c.ok)).toEqual([true, true]);
        expect(good.output).toEqual([{ type: 'logs', lines: ['hello'] }]);
        const broken = await run('FROM a:1\n\nCOPPY . .');
        expect(broken.checks).toEqual([
          expect.objectContaining({
            label: 'Dockerfile parses',
            ok: false,
            message: 'Unknown instruction "COPPY". Did you mean COPY? (line 3)',
          }),
        ]);
        const missing = await run('FROM a:1 AS build\n');
        expect(missing.checks.find((c: Mod) => !c.ok).message).toMatch(
          /# ==== file: \.dockerignore ====/,
        );
        const thrown = await harness.check({
          step: { checks: 'export default () => { throw new Error("boom"); }' },
          code: '',
          workDir,
          root: ROOT,
        });
        expect(thrown.checks[0]).toMatchObject({ ok: false, label: 'The checks run' });
      } finally {
        rmSync(workDir, { recursive: true, force: true });
      }
    },
    T,
  );
});

describe('Compose and workflow helpers', () => {
  it(
    'normalises environment, depends_on, healthcheck tests and interpolation',
    () => {
      expect(rules.envOf({ environment: ['A=1', 'B', 'C=x=y'] })).toEqual({
        A: '1',
        B: null,
        C: 'x=y',
      });
      expect(rules.envOf({ environment: { PORT: 3000 } })).toEqual({ PORT: '3000' });
      expect(rules.dependsOn({ depends_on: ['db'] })).toEqual({
        db: { condition: 'service_started' },
      });
      expect(
        rules.dependsOn({ depends_on: { db: { condition: 'service_healthy' } } }).db.condition,
      ).toBe('service_healthy');
      expect(rules.healthTest({ healthcheck: { test: ['CMD-SHELL', 'pg_isready -U app'] } })).toBe(
        'pg_isready -U app',
      );
      expect(rules.interpolations('a ${X:?need X} $Y ${Z:-1}')).toEqual([
        { name: 'X', op: ':?', arg: 'need X' },
        { name: 'Y', op: null, arg: null },
        { name: 'Z', op: ':-', arg: '1' },
      ]);
      expect(rules.literal('s3cret')).toBe(true);
      expect(rules.literal('${PASS}')).toBe(false);
    },
    T,
  );

  it(
    'reads triggers, uses refs, conditions and untrusted expressions',
    () => {
      expect(rules.triggers({ on: 'push' })).toEqual({ push: {} });
      expect(rules.triggers({ on: ['push', 'pull_request'] })).toEqual({
        push: {},
        pull_request: {},
      });
      expect(rules.triggers({ on: { pull_request: null } })).toEqual({ pull_request: {} });
      expect(rules.usesOf({ uses: 'actions/checkout@v7' })).toEqual({
        action: 'actions/checkout',
        ref: 'v7',
      });
      expect(rules.floatingRef('main')).toBe(true);
      expect(rules.floatingRef('v7')).toBe(false);
      expect(rules.floatingRef('b4ffde65f46336ab88eb53be808477a3936bae11')).toBe(false);
      expect(rules.condition({ if: "${{ github.ref == 'refs/heads/main' }}" })).toBe(
        "github.ref == 'refs/heads/main'",
      );
      expect(rules.expressions('echo "${{ github.event.pull_request.title }}"')).toEqual([
        'github.event.pull_request.title',
      ]);
      expect(rules.UNTRUSTED.test('github.event.pull_request.title')).toBe(true);
      expect(rules.UNTRUSTED.test('github.event_name')).toBe(false);
    },
    T,
  );

  it(
    'picks one friendly message from schema errors',
    () => {
      const unknown = (k: string, known: string[]) => ({
        keyword: 'additionalProperties',
        instancePath: '/jobs/deploy',
        params: { additionalProperty: k },
        parentSchema: { properties: Object.fromEntries(known.map((x) => [x, {}])) },
      });
      // oneOf branches: the normal job refuses "enviroment", the reusable-workflow job refuses three keys.
      const errors = [
        unknown('enviroment', ['environment', 'runs-on', 'steps']),
        { keyword: 'required', instancePath: '/jobs/deploy', params: { missingProperty: 'uses' } },
        unknown('enviroment', ['uses', 'with']),
        unknown('runs-on', ['uses', 'with']),
        { keyword: 'oneOf', instancePath: '/jobs/deploy', params: {} },
      ];
      expect(yamlTools.explainSchemaErrors(errors, null)).toMatchObject({
        path: ['jobs', 'deploy', 'enviroment'],
        message: '"enviroment" is not a valid key in jobs.deploy. Did you mean "environment"?',
      });
      const enumError = yamlTools.explainSchemaErrors(
        [
          { keyword: 'type', instancePath: '/services/api/depends_on', params: { type: 'array' } },
          {
            keyword: 'enum',
            instancePath: '/services/api/depends_on/db/condition',
            params: { allowedValues: ['service_started', 'service_healthy'] },
          },
        ],
        null,
      );
      expect(enumError.message).toBe(
        'services.api.depends_on.db.condition must be one of: "service_started", "service_healthy".',
      );
      expect(
        yamlTools.explainSchemaErrors(
          [
            {
              keyword: 'required',
              instancePath: '/jobs/a',
              params: { missingProperty: 'runs-on' },
            },
            { keyword: 'required', instancePath: '/jobs/a', params: { missingProperty: 'uses' } },
          ],
          null,
        ).message,
      ).toBe('jobs.a is missing one of: runs-on, uses.');
    },
    T,
  );
});

describe.skipIf(!PACK)('YAML and the schemas (needs the docker pack)', () => {
  it(
    'parses with line numbers for keys and values, and friendly errors',
    async () => {
      const y = await yamlTools.loadYaml(
        'services:\n  api:\n    ports:\n      - 3000:3000\n      - "8080:80"\n',
        { lineOffset: 2 },
      );
      expect(y.ok).toBe(true);
      expect(y.line(['services', 'api', 'ports'])).toBe(5);
      expect(y.line(['services', 'api', 'ports', 1])).toBe(7);
      expect(y.line(['services', 'api', 'missing', 'deeper'])).toBe(4);
      expect(y.style(['services', 'api', 'ports', 0])).toBe('PLAIN');
      expect(y.style(['services', 'api', 'ports', 1])).toBe('QUOTE_DOUBLE');
      // YAML 1.2: `on` is a string key, not true.
      expect(Object.keys((await yamlTools.loadYaml('on: push')).data)).toEqual(['on']);
      const tab = await yamlTools.loadYaml('a:\n\tb: 1');
      expect(tab).toMatchObject({ ok: false, error: { line: 2 } });
      expect(tab.error.message).toMatch(/tabs/i);
      const dup = await yamlTools.loadYaml('a: 1\na: 2');
      expect(dup.ok).toBe(false);
      expect(dup.error.message).toMatch(/only once/);
    },
    T,
  );

  it(
    'validates Compose files with the Compose spec',
    async () => {
      const good = await yamlTools.loadYaml(
        'services:\n  db:\n    image: postgres:17-alpine\nvolumes:\n  pgdata:\n',
      );
      expect(await yamlTools.validateSchema('compose', good.data, good, ROOT)).toBeNull();
      const bad = await yamlTools.loadYaml(
        'services:\n  api:\n    image: x\n    depends_on:\n      db: { condition: service_healty }\n',
      );
      expect(await yamlTools.validateSchema('compose', bad.data, bad, ROOT)).toMatchObject({
        line: 5,
        message: expect.stringContaining('must be one of: "service_started", "service_healthy"'),
      });
      const typo = await yamlTools.loadYaml(
        'services:\n  api:\n    image: x\n    port: ["3000:3000"]\n',
      );
      expect((await yamlTools.validateSchema('compose', typo.data, typo, ROOT)).message).toMatch(
        /"port" is not a valid key in services\.api\. Did you mean "ports"\?/,
      );
    },
    T,
  );

  it(
    'validates workflows with the GitHub workflow schema',
    async () => {
      const good = await yamlTools.loadYaml(
        'on: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v7\n',
      );
      expect(await yamlTools.validateSchema('workflow', good.data, good, ROOT)).toBeNull();
      const bad = await yamlTools.loadYaml(
        'on: push\njobs:\n  deploy:\n    enviroment: production\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo\n',
      );
      expect(await yamlTools.validateSchema('workflow', bad.data, bad, ROOT)).toMatchObject({
        line: 4,
        message: '"enviroment" is not a valid key in jobs.deploy. Did you mean "environment"?',
      });
    },
    T,
  );

  it(
    'ctx.compose stops at the first problem with one red line',
    async () => {
      const t = harness.makeTester();
      const ctx = harness.makeContext({
        code: 'services:\n  api:\n    image: x\n    ports: 3000\n',
        step: {},
        root: ROOT,
        main: 'compose.yaml',
        t,
        logs: [],
      });
      expect(await ctx.compose()).toBeNull();
      expect(t.results).toEqual([
        expect.objectContaining({
          ok: false,
          label: 'compose.yaml follows the Compose spec',
          message: expect.stringContaining('(line 4)'),
        }),
      ]);
      const t2 = harness.makeTester();
      const ports = harness.makeContext({
        code: 'services:\n  api:\n    image: x\n    ports: [3000:3000, "80:80"]\n',
        step: {},
        root: ROOT,
        main: 'compose.yaml',
        t: t2,
        logs: [],
      });
      const c = await ports.compose();
      expect(
        rules
          .portsOf(c.data.services.api, c, ['services', 'api', 'ports'])
          .map((p: Mod) => p.quoted),
      ).toEqual([false, true]);
    },
    T,
  );
});

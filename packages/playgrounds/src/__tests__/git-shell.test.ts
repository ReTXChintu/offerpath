import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * The Git plugin's command interpreter (plugins/git/harness/shell.mjs): the
 * learner's lines are parsed here, never by a real shell, and only a fixed set
 * of commands runs, inside the run's sandbox folder. Plain JS in the plugin
 * folder, loaded at run time.
 */
interface Command {
  line: number;
  text: string;
  argv: string[];
  redirect: { op: string; file: string } | null;
  heredoc: { delimiter: string; body: string } | null;
}
interface ExecResult {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}
type Exec = (args: string[], opts: { cwd: string }) => Promise<ExecResult>;
interface RunResult {
  results: {
    line: number;
    text: string;
    code: number | null;
    out: string;
    refused?: boolean;
    timedOut?: boolean;
  }[];
  stoppedAt: number | null;
  error: string | null;
}
interface ShellModule {
  parseScript(source: string): Command[];
  refuseGit(args: string[], ctx: { inside: (p: string) => boolean }): string | null;
  runProgram(
    binary: string,
    args: string[],
    opts: { cwd: string; env?: Record<string, string>; timeoutMs?: number },
  ): Promise<ExecResult>;
  Session: new (opts: {
    root: string;
    cwd?: string;
    exec: Exec;
    test?: unknown;
    privileged?: boolean;
  }) => { run(commands: Command[]): Promise<RunResult>; cwd: string };
}

const shellUrl = pathToFileURL(join(__dirname, '../../../../plugins/git/harness/shell.mjs')).href;
let shell: ShellModule;
let root: string;
let repo: string;

/** A fake git: records the calls and answers "ok". */
function fakeGit(answer: (args: string[]) => Partial<ExecResult> = () => ({})) {
  const calls: string[][] = [];
  const exec: Exec = async (args) => {
    calls.push(args);
    return { code: 0, stdout: '', stderr: '', timedOut: false, ...answer(args) };
  };
  return { exec, calls };
}

const session = (exec: Exec, extra: Record<string, unknown> = {}) =>
  new shell.Session({ root, cwd: repo, exec, ...extra });

beforeAll(async () => {
  shell = (await import(shellUrl)) as ShellModule;
  root = mkdtempSync(join(tmpdir(), 'op-git-shell-'));
  repo = join(root, 'repo');
  mkdirSync(join(repo, '.git'), { recursive: true });
  // A bare repository next to the repo, as the remote steps have (../origin.git).
  for (const d of ['objects', 'refs', 'hooks'])
    mkdirSync(join(root, 'origin.git', d), { recursive: true });
  writeFileSync(join(root, 'origin.git', 'HEAD'), 'ref: refs/heads/main\n');
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('parsing (shell-like quoting, no shell)', () => {
  it('splits words and keeps quoted text together', { timeout: 5_000 }, () => {
    const [c] = shell.parseScript(`git commit -m "Fix \\"quoted\\" total" --author='A B <a@b.c>'`);
    expect(c!.argv).toEqual(['git', 'commit', '-m', 'Fix "quoted" total', '--author=A B <a@b.c>']);
  });

  it(
    'keeps single quotes literal, joins continued lines, skips comments',
    { timeout: 5_000 },
    () => {
      const cmds = shell.parseScript(
        [
          '# a comment',
          '',
          "echo 'price: $5 # not a comment' > note.txt",
          'git log --oneline \\',
          '  --graph   # trailing comment',
          'git branch rescue HEAD@{1}',
        ].join('\n'),
      );
      expect(cmds.map((c) => c.argv)).toEqual([
        ['echo', 'price: $5 # not a comment'],
        ['git', 'log', '--oneline', '--graph'],
        ['git', 'branch', 'rescue', 'HEAD@{1}'],
      ]);
      expect(cmds[0]!.redirect).toEqual({ op: '>', file: 'note.txt' });
      expect(cmds.map((c) => c.line)).toEqual([3, 4, 6]);
    },
  );

  it('reads a here-document up to its delimiter', { timeout: 5_000 }, () => {
    const cmds = shell.parseScript(
      [
        "cat > settings.env <<'EOF'",
        'PORT=3000',
        '',
        'TIMEOUT=60',
        'EOF',
        'git add settings.env',
      ].join('\n'),
    );
    expect(cmds).toHaveLength(2);
    expect(cmds[0]!.heredoc).toEqual({ delimiter: 'EOF', body: 'PORT=3000\n\nTIMEOUT=60\n' });
    expect(cmds[0]!.redirect).toEqual({ op: '>', file: 'settings.env' });
    expect(cmds[1]!.line).toBe(6);
  });

  it.each([
    ['git log | head', /Pipes/],
    ['git add . ; git commit -m x', /one command per line/],
    ['git add . && git commit -m x', /one command per line/],
    ['echo $HOME', /\$variables/],
    ['echo "$(whoami)"', /\$variables/],
    ['echo `id`', /Subshells and backticks/],
    ['git status 2> err.txt', /Only > and >>/],
    ['git status > a.txt > b.txt', /Only one/],
    ['echo "open', /quote is not closed/],
    ["cat > a.txt <<'EOF'\nline", /never ends/],
  ])('refuses %j with a friendly message', { timeout: 5_000 }, (line, message) => {
    expect(() => shell.parseScript(line)).toThrow(message);
  });

  it('reports the line of the problem', { timeout: 5_000 }, () => {
    let line: number | undefined;
    try {
      shell.parseScript('git status\n\ngit log | less');
    } catch (e) {
      line = (e as { line?: number }).line;
    }
    expect(line).toBe(3);
  });
});

describe('which git commands may run', () => {
  const inside = (p: string) => !p.startsWith('../../');
  const refuse = (line: string) =>
    shell.refuseGit(shell.parseScript(line)[0]!.argv.slice(1), { inside });

  it.each([
    'git status',
    'git switch -c feature/search',
    'git commit -m "Add search"',
    'git commit --amend --no-edit',
    'git log --oneline main..feature',
    'git rebase --autosquash main',
    'git revert -m 1 HEAD',
    'git push origin release/2.4',
    'git clone ../origin.git copy',
    'git config user.name "Sam"',
    'git config --get core.editor',
    'git config pull.rebase true',
    'git bisect run npm test',
    'git --no-pager log -1',
    'git add -A',
  ])('runs %j', { timeout: 5_000 }, (line) => {
    expect(refuse(line)).toBeNull();
  });

  it.each([
    ['git -c core.hooksPath=hooks commit -m x', /before the command/],
    ['git -C /etc status', /before the command/],
    ['git --git-dir=../x status', /before the command/],
    ['git config --global user.name Sam', /no --global/],
    ['git config core.hooksPath hooks', /not supported/],
    ['git config alias.st "!sh -c id"', /not supported/],
    ['git config filter.x.clean "rm -rf ."', /not supported/],
    ['git clone https://github.com/x/y.git', /never a URL/],
    ['git clone git@github.com:x/y.git', /never a URL/],
    ['git clone "ext::sh -c id" x', /never a URL/],
    ['git clone /etc x', /relative path/],
    ['git clone ../../outside x', /outside/],
    ['git clone --upload-pack=touch ../origin.git x', /not supported/],
    ['git clone --template=t ../origin.git x', /not supported/],
    ['git clone -c core.fsmonitor=x ../origin.git x', /-c/],
    ['git fetch -u touch origin', /upload-pack/],
    ['git push --receive-pack=touch origin main', /not supported/],
    ['git rebase -i main', /no editor/],
    ['git rebase --exec "npm test" main', /not supported|shell commands/],
    ['git bisect run sh -c "exit 1"', /git bisect run npm test/],
    ['git add -p', /interactive/],
    ['git checkout -p', /interactive/],
    ['git commit -e -m x', /interactive/],
    ['git grep -O foo', /pager/],
    ['git submodule add ../origin.git sub', /not available/],
    ['git daemon', /not available/],
    ['git filter-branch --tree-filter "rm x" HEAD', /not available/],
    ['git help commit', /manual page/],
    ['git diff --output=notes.txt', /output panel/],
    ['git show HEAD:.git/config', /Git’s own/],
  ])('refuses %j', { timeout: 5_000 }, (line, message) => {
    expect(refuse(line)).toMatch(message);
  });
});

describe('running a script in the sandbox', () => {
  it(
    'writes files with echo and a here-document, and passes git its words',
    { timeout: 10_000 },
    async () => {
      const git = fakeGit((args) => (args[0] === 'status' ? { stdout: '## main\n' } : {}));
      const run = await session(git.exec).run(
        shell.parseScript(
          [
            'echo "one" > notes.txt',
            'echo "two" >> notes.txt',
            "cat > settings.env <<'EOF'",
            'PORT=3000',
            'TIMEOUT=60',
            'EOF',
            'mkdir -p src/lib',
            'touch src/lib/empty.js',
            'git status --short --branch',
            'cat notes.txt',
            'ls',
          ].join('\n'),
        ),
      );
      expect(run.error).toBeNull();
      expect(readFileSync(join(repo, 'notes.txt'), 'utf8')).toBe('one\ntwo\n');
      expect(readFileSync(join(repo, 'settings.env'), 'utf8')).toBe('PORT=3000\nTIMEOUT=60\n');
      expect(readFileSync(join(repo, 'src/lib/empty.js'), 'utf8')).toBe('');
      expect(git.calls).toEqual([['status', '--short', '--branch']]);
      expect(run.results.map((r) => r.out)).toContain('## main');
      expect(run.results.at(-2)!.out).toBe('one\ntwo');
      expect(run.results.at(-1)!.out.split('\n')).toEqual(['notes.txt', 'settings.env', 'src/']);
    },
  );

  it.each([
    ['echo x > .git/config', /Git’s own/],
    ['echo x > .git/hooks/pre-commit', /Git’s own/],
    ['rm -rf .git', /Git’s own/],
    ['echo x > ../../escape.txt', /outside/],
    ['cat /etc/passwd', /relative path/],
    ['rm *.log', /wildcards/],
    ['cd ..\ncd ..', /outside/],
    ['vim app.js', /no editor/],
    ['curl http://example.com', /not available/],
    ['npm install left-pad', /npm test/],
    ['git log > log.txt', /echo and cat only/],
    ['echo x > ../origin.git/hooks/post-receive', /bare repository/],
    ['cd ../origin.git\ntouch hooks/pre-receive', /bare repository/],
  ])('refuses %j and stops there', { timeout: 10_000 }, async (script, message) => {
    const git = fakeGit();
    const run = await session(git.exec).run([
      ...shell.parseScript(script),
      ...shell.parseScript('git status'),
    ]);
    expect(run.error).toMatch(message);
    expect(run.results.at(-1)!.refused).toBe(true);
    expect(git.calls).toEqual([]);
  });

  it('inverts the exit code with !, as a shell does', { timeout: 10_000 }, async () => {
    const git = fakeGit(() => ({ code: 1, stdout: 'CONFLICT (content)\n' }));
    const run = await session(git.exec).run(shell.parseScript('! git merge feature'));
    expect(run.results[0]!.code).toBe(0);
  });

  it(
    'runs npm test from the step’s test.json, and git bisect run with it',
    { timeout: 10_000 },
    async () => {
      writeFileSync(join(repo, 'price.js'), 'export const withGst = (p) => p * 1.81;\n');
      let marks = 0;
      const git = fakeGit((args) => {
        if (args[0] !== 'bisect') return {};
        marks++;
        if (marks === 1)
          writeFileSync(join(repo, 'price.js'), 'export const withGst = (p) => p * 1.18;\n');
        return {
          stdout:
            marks < 2 ? 'Bisecting: 0 revisions left\n' : "abc123 is the first 'bad' commit\n",
        };
      });
      const test = { name: 'adds 18% GST', file: 'price.js', contains: '* 1.18' };
      const s = session(git.exec, { test });
      const red = await s.run(shell.parseScript('npm test'));
      expect(red.results[0]).toMatchObject({ code: 1 });
      expect(red.results[0]!.out).toContain('✗ adds 18% GST');
      const run = await s.run(shell.parseScript('git bisect run npm test'));
      expect(git.calls).toEqual([
        ['bisect', 'bad'],
        ['bisect', 'good'],
      ]);
      expect(run.results[0]!.code).toBe(0);
      expect(run.results[0]!.out).toContain('bisect found first bad commit');
    },
  );

  it('stops a command that hangs, and the lines after it', { timeout: 20_000 }, async () => {
    const hang = join(root, 'hang.mjs');
    writeFileSync(hang, 'setInterval(() => {}, 1000);\n');
    const exec: Exec = (args, { cwd }) =>
      shell.runProgram(process.execPath, [hang, ...args], { cwd, timeoutMs: 700 });
    const started = Date.now();
    const run = await session(exec).run(shell.parseScript('git status\ngit log'));
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(run.stoppedAt).toBe(1);
    expect(run.results).toHaveLength(1);
    expect(run.results[0]).toMatchObject({ timedOut: true });
    expect(run.error).toMatch(/did not finish in time/);
  });

  it('runs a real program and collects its output and exit code', { timeout: 20_000 }, async () => {
    const r = await shell.runProgram(
      process.execPath,
      ['-e', 'process.stdout.write("out"); process.stderr.write("err"); process.exit(3)'],
      { cwd: root, timeoutMs: 10_000 },
    );
    expect(r).toEqual({ code: 3, stdout: 'out', stderr: 'err', timedOut: false });
  });
});

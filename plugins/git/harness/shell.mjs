// The Git plugin's tiny command interpreter. The learner writes git commands,
// one per line, like in a terminal; this runs them WITHOUT a real shell: each
// line is parsed here (shell-like quoting) and only a fixed set of commands runs:
//
//   git <args>                       (checked first: see refuseGit)
//   echo [-n] text...  [> file | >> file]
//   cat file...                      (prints)
//   cat > file <<'EOF' … EOF         (writes; also >>, and `cat <<'EOF' > file`)
//   rm [-f] [-r] file...   mkdir [-p] dir...   touch file...   ls [-a] [dir]
//   cd dir   pwd   npm test         (npm test runs the step's own test.json)
//   # comments, blank lines, a trailing \ joins the next line
//
// No pipes, no `;` or `&&`, no $variables, no globs in file commands, and every
// path stays inside the run's sandbox folder (never inside .git for writes).
// A step's setup script uses the same language plus `author "Name" email`.
//
// The module has no dependencies: the harness gives it the function that runs
// git (`exec`), so the unit tests can run it with a fake git.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export class ShellError extends Error {
  constructor(message, line) {
    super(message);
    this.name = 'ShellError';
    this.line = line;
  }
}

const OPERATORS = new Set(['|', '&', ';', '(', ')', '`', '<']);

/**
 * Splits one logical line into words. Returns { words, redirects, heredoc }.
 * Quotes: '...' is literal; "..." allows \" \\ \$ \` escapes; a backslash
 * outside quotes escapes the next character. Unquoted # starts a comment.
 */
export function tokenize(text, lineNo = 1) {
  const words = [];
  const ops = []; // { op, index } where index is the word index it precedes
  let cur = '';
  let inWord = false;
  let i = 0;
  const push = () => {
    if (inWord) words.push(cur);
    cur = '';
    inWord = false;
  };
  while (i < text.length) {
    const c = text[i];
    if (c === ' ' || c === '\t') {
      push();
      i++;
      continue;
    }
    if (c === '#' && !inWord) break;
    if (c === "'") {
      const end = text.indexOf("'", i + 1);
      if (end < 0) throw new ShellError('A quote is not closed: add the missing \'.', lineNo);
      cur += text.slice(i + 1, end);
      inWord = true;
      i = end + 1;
      continue;
    }
    if (c === '"') {
      i++;
      let closed = false;
      while (i < text.length) {
        const d = text[i];
        if (d === '"') {
          closed = true;
          i++;
          break;
        }
        if (d === '\\' && i + 1 < text.length && '"\\$`'.includes(text[i + 1])) {
          cur += text[i + 1];
          i += 2;
          continue;
        }
        if (d === '$' || d === '`')
          throw new ShellError(
            `This playground does not expand ${d === '$' ? '$variables' : 'backticks'}. Put the text in single quotes to keep a ${d} as it is.`,
            lineNo,
          );
        cur += d;
        i++;
      }
      if (!closed) throw new ShellError('A quote is not closed: add the missing ".', lineNo);
      inWord = true;
      continue;
    }
    if (c === '\\') {
      if (i + 1 < text.length) cur += text[i + 1];
      inWord = true;
      i += 2;
      continue;
    }
    if (c === '$')
      throw new ShellError(
        'This playground does not expand $variables or $(commands). Write the value itself.',
        lineNo,
      );
    if (c === '>' || (c === '<' && text[i + 1] === '<')) {
      // `2>` and the like: refuse rather than guess.
      if (inWord && /^\d+$/.test(cur))
        throw new ShellError('Only > and >> (into a file) are supported here.', lineNo);
      push();
      let op = c;
      if (text[i + 1] === c) op += c;
      if (op === '<<' && text[i + 2] === '-') op = '<<-';
      i += op.length;
      if (text[i] === '&' || text[i] === '|')
        throw new ShellError('Only > and >> (into a file) are supported here.', lineNo);
      ops.push({ op, index: words.length });
      continue;
    }
    if (OPERATORS.has(c)) {
      const what =
        c === '|'
          ? 'Pipes (|) are'
          : c === ';' || c === '&'
            ? 'Several commands on one line (; && &) are'
            : c === '<'
              ? 'Reading a file with < is'
              : 'Subshells and backticks are';
      throw new ShellError(`${what} not supported here. Write one command per line.`, lineNo);
    }
    cur += c;
    inWord = true;
    i++;
  }
  push();

  // Pull the operators' targets out of the words.
  const redirects = [];
  let heredoc = null;
  const removed = new Set();
  for (const { op, index } of ops) {
    if (index >= words.length || removed.has(index))
      throw new ShellError(`${op} needs a ${op.startsWith('<<') ? 'delimiter, like EOF' : 'file name'} after it.`, lineNo);
    removed.add(index);
    if (op.startsWith('<<')) {
      if (heredoc) throw new ShellError('Only one << per command.', lineNo);
      heredoc = { delimiter: words[index], stripTabs: op === '<<-' };
    } else redirects.push({ op, file: words[index] });
  }
  if (redirects.length > 1) throw new ShellError('Only one > or >> per command.', lineNo);
  return { words: words.filter((_, n) => !removed.has(n)), redirect: redirects[0] ?? null, heredoc };
}

/**
 * The script as commands: { line, text, argv, redirect, heredoc: { delimiter, body } }.
 * Throws a ShellError (with its line) at the first line that can't be parsed.
 */
export function parseScript(source) {
  const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n');
  const commands = [];
  for (let n = 0; n < lines.length; n++) {
    const first = n + 1;
    let text = lines[n];
    // A trailing backslash joins the next line (outside a comment).
    while (/(^|[^\\])(\\\\)*\\$/.test(text) && !/^\s*#/.test(text) && n + 1 < lines.length) {
      text = text.slice(0, -1) + lines[++n];
    }
    if (!text.trim() || /^\s*#/.test(text)) continue;
    const { words, redirect, heredoc } = tokenize(text, first);
    if (!words.length) {
      if (redirect || heredoc) throw new ShellError('A redirect needs a command before it.', first);
      continue;
    }
    let doc = null;
    if (heredoc) {
      const body = [];
      let closed = false;
      while (++n < lines.length) {
        const l = heredoc.stripTabs ? lines[n].replace(/^\t+/, '') : lines[n];
        if (l === heredoc.delimiter || l.trimEnd() === heredoc.delimiter) {
          closed = true;
          break;
        }
        body.push(l);
      }
      if (!closed)
        throw new ShellError(
          `The text that starts on line ${first} never ends: add a line with just ${heredoc.delimiter}.`,
          first,
        );
      doc = { delimiter: heredoc.delimiter, body: body.length ? body.join('\n') + '\n' : '' };
    }
    commands.push({ line: first, text: text.trim(), argv: words, redirect, heredoc: doc });
  }
  return commands;
}

// ---------------------------------------------------------------------------
// What git may run.

/** Subcommands this playground runs. Anything else is refused with a reason. */
export const GIT_SUBCOMMANDS = new Set([
  'add', 'bisect', 'blame', 'branch', 'cat-file', 'check-ignore', 'checkout', 'cherry',
  'cherry-pick', 'clean', 'clone', 'commit', 'config', 'count-objects', 'describe', 'diff',
  'fetch', 'for-each-ref', 'fsck', 'grep', 'hash-object', 'init', 'log', 'ls-files', 'ls-remote', 'ls-tree',
  'merge', 'merge-base', 'mv', 'name-rev', 'pull', 'push', 'range-diff', 'rebase', 'reflog',
  'remote', 'reset', 'restore', 'rev-list', 'rev-parse', 'revert', 'rm', 'shortlog', 'show',
  'show-branch', 'show-ref', 'stash', 'status', 'switch', 'symbolic-ref', 'tag', 'version',
  'whatchanged',
]);

/** Config keys the learner may set (in the repo's own config only). */
export const CONFIG_KEYS = new Set([
  'user.name', 'user.email', 'init.defaultbranch', 'pull.rebase', 'pull.ff', 'merge.ff',
  'merge.conflictstyle', 'rerere.enabled', 'push.default', 'push.autosetupremote',
  'rebase.autosquash', 'rebase.autostash', 'rebase.updaterefs', 'fetch.prune', 'color.ui',
  'commit.verbose', 'log.decorate', 'branch.sort', 'tag.sort', 'diff.algorithm',
]);

const NO_EDITOR =
  'There is no editor or keyboard prompt here, so interactive modes (-i, -p) can’t run.';

const isAbsolute = (p) => /^([\\/]|~|[A-Za-z]:)/.test(p);

/**
 * Why a git command is refused, or null when it may run. `ctx.inside(p)` says
 * whether a path (relative to the current folder) stays in the sandbox.
 */
export function refuseGit(args, ctx) {
  if (!args.length) return 'Write a git command, for example `git status`.';
  let a = args;
  while (a[0] === '--no-pager' || a[0] === '-P') a = a.slice(1);
  const sub = a[0];
  if (sub === '--version' || sub === 'version') return null;
  if (sub.startsWith('-'))
    return `\`git ${sub}\` before the command is not supported here (no -c, -C, --git-dir or --work-tree): write \`git <command> …\`.`;
  if (sub === 'help' || a.includes('--help'))
    return '`git help` opens a browser or a manual page, which this playground has none of. Read the lesson’s idea, or try `git <command> -h` for the short usage.';
  if (!GIT_SUBCOMMANDS.has(sub))
    return `\`git ${sub}\` is not available in this playground. It runs the everyday commands: status, add, commit, log, diff, branch, switch, merge, rebase, reset, revert, stash, tag, cherry-pick, reflog, bisect and the like.`;
  const rest = a.slice(1);

  for (const arg of rest) {
    const value = arg.startsWith('-') && arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : arg;
    if (/^--config-env(=|$)/.test(arg) || (sub === 'clone' && /^(-c|--config)(=|$)/.test(arg)))
      return 'Config overrides on the command line (-c) are not supported here.';
    if (/:\/\/|::/.test(value) || /^[\w.-]+@[\w.-]+:/.test(value))
      return 'Only repositories in this playground’s own folder can be used (a path such as ../origin.git), never a URL.';
    if (isAbsolute(value) && !(sub === 'rev-parse' || /^:\//.test(value)))
      return `Use a relative path: \`${value}\` points outside this playground.`;
    if (/(^|[\\/])\.\.([\\/]|$)/.test(value) && !ctx.inside(value))
      return `\`${value}\` points outside this playground’s folder.`;
    if (/^--(template|separate-git-dir|exec-path|upload-pack|receive-pack|exec)(=|$)/.test(arg))
      return `\`${arg.split('=')[0]}\` is not supported here.`;
    if (/^--(recurse-submodules|recursive)(=|$)/.test(arg)) return 'Submodules are not part of this playground.';
    if (/^--output(-directory)?(=|$)/.test(arg))
      return 'Writing git’s output to a file is not supported here: the output panel shows it.';
    if (/(^|[\\/:])\.git[\\/]/i.test(value))
      return 'Files inside .git are Git’s own: use git commands instead of naming them.';
  }

  const has = (...flags) => rest.some((r) => flags.includes(r) || flags.some((f) => f.startsWith('--') && r.startsWith(f + '=')));
  // Short flags can be grouped: -ip, -am.
  const hasShort = (letter) => rest.some((r) => /^-[a-zA-Z]+$/.test(r) && r.includes(letter));

  switch (sub) {
    case 'add':
      if (has('--patch', '--interactive', '--edit') || hasShort('p') || hasShort('i') || hasShort('e'))
        return NO_EDITOR;
      break;
    case 'commit':
      if (has('--patch', '--interactive', '--edit', '-e') || hasShort('p')) return NO_EDITOR;
      break;
    case 'checkout':
    case 'restore':
    case 'reset':
    case 'stash':
      if (has('--patch') || hasShort('p')) return NO_EDITOR;
      break;
    case 'clean':
      if (has('-i', '--interactive') || hasShort('i')) return NO_EDITOR;
      break;
    case 'rebase':
      if (has('-i', '--interactive') || hasShort('i'))
        return 'There is no editor here, so `git rebase -i` can’t open its todo list. To squash commits, use `git reset --soft <base>` and commit again; to fold a fix into an older commit, make it with `git commit --fixup=<commit>` and run `git rebase --autosquash <base>` (no -i needed since Git 2.44).';
      if (has('-x', '--exec')) return '`git rebase --exec` runs shell commands, which this playground does not have.';
      if (has('--edit-todo')) return NO_EDITOR;
      break;
    case 'bisect':
      if (rest[0] === 'run' && !(rest[1] === 'npm' && rest[2] === 'test' && rest.length === 3))
        return 'Here `git bisect run` works with one command: `git bisect run npm test` (the step’s own test).';
      if (rest[0] === 'visualize' || rest[0] === 'view') return '`git bisect visualize` opens a window; use `git bisect log` or `git log --oneline` instead.';
      break;
    case 'grep':
      if (has('-O', '--open-files-in-pager')) return '`git grep -O` opens a pager, which this playground has none of.';
      break;
    case 'tag':
      if (has('-e', '--edit')) return NO_EDITOR;
      break;
    case 'merge':
    case 'cherry-pick':
    case 'revert':
      if (has('-e', '--edit')) return NO_EDITOR;
      break;
    case 'config':
      return refuseConfig(rest);
    case 'fetch':
    case 'clone':
    case 'pull':
      if (sub !== 'pull' && has('-u')) return '`-u` (upload-pack) is not supported here.';
      break;
    case 'branch':
      if (has('--edit-description')) return NO_EDITOR;
      break;
    default:
      break;
  }
  return null;
}

function refuseConfig(rest) {
  if (rest.some((r) => ['--global', '--system', '--file', '-f', '--blob', '--worktree', '--includes'].includes(r.split('=')[0])))
    return 'Here `git config` changes only this repository’s own settings (no --global, --system or --file): the playground keeps your real Git setup untouched.';
  if (rest.some((r) => ['-e', '--edit', 'edit'].includes(r))) return NO_EDITOR;
  const words = rest.filter((r) => !r.startsWith('-'));
  const writes =
    rest.some((r) => /^--(unset|unset-all|add|replace-all|rename-section|remove-section)$/.test(r)) ||
    ['set', 'unset', 'rename-section', 'remove-section'].includes(words[0]) ||
    (!['get', 'list', 'get-regexp', 'get-urlmatch', 'get-color', 'get-colorbool'].includes(words[0]) && !rest.some((r) => /^(--get|--get-all|--get-regexp|--list|-l)$/.test(r)) && words.length >= 2);
  if (!writes) return null;
  const key = (['set', 'unset'].includes(words[0]) ? words[1] : words[0]) ?? '';
  if (!CONFIG_KEYS.has(key.toLowerCase()))
    return `Setting \`${key || '(no key)'}\` is not supported here. You can set: user.name, user.email, pull.rebase, merge.ff, merge.conflictStyle, rerere.enabled, push.default, rebase.autoSquash and a few more everyday settings.`;
  return null;
}

// ---------------------------------------------------------------------------
// Running a script.

const MAX_OUT = 6000;
const cap = (s) => (s.length > MAX_OUT ? s.slice(0, MAX_OUT) + `\n… (${s.length - MAX_OUT} more characters)` : s);

/** Kills a process and everything it started. */
export function killTree(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (process.platform === 'win32')
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    else process.kill(-child.pid, 'SIGKILL');
  } catch {
    /* already gone */
  }
  try {
    child.kill('SIGKILL');
  } catch {
    /* already gone */
  }
}

/**
 * Runs a program with no stdin, collects its output, and stops it (and what it
 * started) after `timeoutMs`: { code, stdout, stderr, timedOut }.
 */
export function runProgram(binary, args, { cwd, env, timeoutMs = 10_000 }) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(binary, args, {
        cwd,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        detached: process.platform !== 'win32',
      });
    } catch (e) {
      resolve({ code: 127, stdout: '', stderr: String(e?.message ?? e), timedOut: false });
      return;
    }
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      if (stdout.length < 1_000_000) stdout += d;
    });
    child.stderr.on('data', (d) => {
      if (stderr.length < 1_000_000) stderr += d;
    });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, timeoutMs);
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ code: 127, stdout, stderr: stderr + String(e?.message ?? e), timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: timedOut ? null : code, stdout, stderr, timedOut });
    });
  });
}

/**
 * A sandboxed session: a root folder, a current folder, and the function that
 * runs git. `exec(args, { cwd })` → { code, stdout, stderr, timedOut }.
 * `test` is the step's test.json ({ name, file, contains } or a list), used by
 * `npm test` and `git bisect run npm test`.
 */
export class Session {
  constructor({ root, cwd = root, exec, test = null, privileged = false, onAuthor }) {
    this.root = path.resolve(root);
    this.cwd = path.resolve(cwd);
    this.exec = exec;
    this.test = test;
    this.privileged = privileged;
    this.onAuthor = onAuthor;
  }

  inside(p, from = this.cwd) {
    const full = path.resolve(from, p);
    return full === this.root || full.startsWith(this.root + path.sep);
  }

  /** A path in the sandbox, or a ShellError. `write` paths may not be inside .git. */
  resolve(p, { write = false } = {}) {
    if (!p) throw new ShellError('A file name is missing.');
    if (isAbsolute(p)) throw new ShellError(`Use a relative path: \`${p}\` points outside this playground.`);
    if (/[*?[\]]/.test(p)) throw new ShellError(`Name each file: wildcards like \`${p}\` are not expanded here.`);
    const full = path.resolve(this.cwd, p);
    if (!this.inside(full)) throw new ShellError(`\`${p}\` is outside this playground’s folder.`);
    if (write && (path.relative(this.root, full).split(path.sep).some((s) => s.toLowerCase() === '.git') || this.inGitDir(full)))
      throw new ShellError('Files inside .git (or a bare repository) are Git’s own: change them with git commands, not by hand.');
    return full;
  }

  /** True when `full` is inside a Git directory: a folder with HEAD, objects/ and refs/ (a bare repository too). */
  inGitDir(full) {
    for (let dir = path.dirname(full); this.inside(dir); dir = path.dirname(dir)) {
      if (
        fs.existsSync(path.join(dir, 'HEAD')) &&
        fs.existsSync(path.join(dir, 'objects')) &&
        fs.existsSync(path.join(dir, 'refs'))
      )
        return true;
      if (dir === this.root) break;
    }
    return false;
  }

  rel(full) {
    const r = path.relative(this.root, full).split(path.sep).join('/');
    return r || '.';
  }

  /** Runs every command; stops at the first one that is refused. */
  async run(commands) {
    const results = [];
    for (const cmd of commands) {
      let r;
      try {
        r = await this.one(cmd);
      } catch (e) {
        if (!(e instanceof ShellError)) throw e;
        results.push({ line: cmd.line, text: cmd.text, code: 2, out: e.message, refused: true });
        return { results, stoppedAt: cmd.line, error: e.message };
      }
      results.push({ line: cmd.line, text: cmd.text, ...r, out: cap(r.out ?? '') });
      if (r.timedOut) return { results, stoppedAt: cmd.line, error: r.out };
    }
    return { results, stoppedAt: null, error: null };
  }

  async one(cmd) {
    // `! command`: the command is expected to fail (as in a shell, the exit code is inverted).
    if (cmd.argv[0] === '!' && cmd.argv.length > 1) {
      const r = await this.one({ ...cmd, argv: cmd.argv.slice(1) });
      return r.timedOut ? r : { ...r, code: r.code === 0 ? 1 : 0 };
    }
    const { argv, redirect, heredoc } = cmd;
    const [name, ...args] = argv;
    if (redirect && !['echo', 'cat', 'printf'].includes(name))
      throw new ShellError('Here > and >> work with echo and cat only.');
    if (heredoc && name !== 'cat') throw new ShellError('Here << works with cat only: cat > file <<\'EOF\'.');
    switch (name) {
      case 'git':
        return this.git(args);
      case 'echo': {
        let words = args;
        let newline = true;
        if (words[0] === '-n') {
          newline = false;
          words = words.slice(1);
        }
        if (words[0] === '-e') words = words.slice(1);
        const text = words.join(' ') + (newline ? '\n' : '');
        if (redirect) return this.writeOut(redirect, text);
        return { code: 0, out: text.replace(/\n$/, '') };
      }
      case 'printf':
        throw new ShellError('Use echo "text" > file, or cat > file <<\'EOF\' for several lines.');
      case 'cat': {
        if (heredoc) {
          if (!redirect) return { code: 0, out: heredoc.body.replace(/\n$/, '') };
          if (args.length) throw new ShellError('With << the text comes from the lines below: write cat > file <<\'EOF\'.');
          return this.writeOut(redirect, heredoc.body);
        }
        if (redirect) throw new ShellError('To write a file, give its text: cat > file <<\'EOF\', then the lines, then EOF.');
        if (!args.length) throw new ShellError('cat needs a file name.');
        let out = '';
        for (const f of args) {
          const full = this.resolve(f);
          if (!fs.existsSync(full) || fs.statSync(full).isDirectory())
            return { code: 1, out: out + `cat: ${f}: No such file` };
          out += fs.readFileSync(full, 'utf8');
        }
        return { code: 0, out: out.replace(/\n$/, '') };
      }
      case 'rm': {
        const flags = args.filter((a) => a.startsWith('-') && a !== '--');
        const files = args.filter((a) => !a.startsWith('-'));
        const recursive = flags.some((f) => /^-[a-zA-Z]*[rR]/.test(f) || f === '--recursive');
        const force = flags.some((f) => /^-[a-zA-Z]*f/.test(f) || f === '--force');
        if (!files.length) throw new ShellError('rm needs a file name.');
        for (const f of files) {
          const full = this.resolve(f, { write: true });
          if (full === this.root || full === this.cwd) throw new ShellError('That would delete the whole folder you are in.');
          if (!fs.existsSync(full)) {
            if (force) continue;
            return { code: 1, out: `rm: cannot remove '${f}': No such file or directory` };
          }
          if (fs.statSync(full).isDirectory() && !recursive)
            return { code: 1, out: `rm: cannot remove '${f}': Is a directory (use rm -r)` };
          fs.rmSync(full, { recursive: true, force: true });
        }
        return { code: 0, out: '' };
      }
      case 'mkdir': {
        const dirs = args.filter((a) => !a.startsWith('-'));
        if (!dirs.length) throw new ShellError('mkdir needs a folder name.');
        for (const d of dirs) fs.mkdirSync(this.resolve(d, { write: true }), { recursive: true });
        return { code: 0, out: '' };
      }
      case 'touch': {
        if (!args.length) throw new ShellError('touch needs a file name.');
        for (const f of args) {
          const full = this.resolve(f, { write: true });
          fs.mkdirSync(path.dirname(full), { recursive: true });
          if (!fs.existsSync(full)) fs.writeFileSync(full, '');
        }
        return { code: 0, out: '' };
      }
      case 'ls': {
        const all = args.some((a) => /^-[a-zA-Z]*a/.test(a));
        const target = args.find((a) => !a.startsWith('-')) ?? '.';
        const full = this.resolve(target);
        if (!fs.existsSync(full)) return { code: 2, out: `ls: cannot access '${target}': No such file or directory` };
        if (!fs.statSync(full).isDirectory()) return { code: 0, out: target };
        const names = fs
          .readdirSync(full, { withFileTypes: true })
          .filter((e) => all || !e.name.startsWith('.'))
          .map((e) => e.name + (e.isDirectory() ? '/' : ''))
          .sort();
        return { code: 0, out: (all ? ['./', '../', ...names] : names).join('\n') };
      }
      case 'cd': {
        if (args.length !== 1) throw new ShellError('cd needs one folder name.');
        const full = this.resolve(args[0]);
        if (!fs.existsSync(full) || !fs.statSync(full).isDirectory())
          return { code: 1, out: `cd: ${args[0]}: No such folder` };
        this.cwd = full;
        return { code: 0, out: '' };
      }
      case 'pwd':
        return { code: 0, out: '~/' + this.rel(this.cwd) };
      case 'npm':
        if (args.join(' ') === 'test' || args.join(' ') === 'run test') return this.npmTest();
        throw new ShellError('Here npm runs one thing: `npm test` (the step’s own test).');
      case 'author':
        if (!this.privileged) break;
        this.onAuthor?.(args[0], args[1]);
        return { code: 0, out: '' };
      default:
        break;
    }
    if (['vim', 'vi', 'nano', 'code', 'emacs', 'notepad'].includes(name))
      throw new ShellError(`There is no editor here. To write a file, use echo "text" > file, or cat > file <<'EOF', then the lines, then EOF.`);
    throw new ShellError(
      `\`${name}\` is not available here. This playground runs git and a few file commands: echo, cat, rm, mkdir, touch, ls, cd, pwd and npm test.`,
    );
  }

  writeOut(redirect, text) {
    const full = this.resolve(redirect.file, { write: true });
    fs.mkdirSync(path.dirname(full), { recursive: true });
    if (redirect.op === '>>') fs.appendFileSync(full, text);
    else fs.writeFileSync(full, text);
    return { code: 0, out: '' };
  }

  async git(args) {
    const why = refuseGit(args, { inside: (p) => this.inside(p) });
    if (why) throw new ShellError(why);
    if (args[0] === 'bisect' && args[1] === 'run') return this.bisectRun();
    const r = await this.exec(args, { cwd: this.cwd });
    if (r.timedOut)
      return { code: null, timedOut: true, out: `Stopped: \`git ${args.join(' ')}\` did not finish in time. Is it waiting for something?` };
    const text = r.stdout + (r.stderr ? (r.stdout && !r.stdout.endsWith('\n') ? '\n' : '') + r.stderr : '');
    // Progress lines that overwrite themselves (\r) show only their last state.
    let out = text.replace(/[^\n]*\r(?!\n)/g, '').replace(/\n$/, '');
    if (/Aborting commit due to empty commit message|no tag message\?/.test(out))
      out += '\n(There is no editor here: give the message on the line, with -m "…".)';
    return { code: r.code, out };
  }

  testRules() {
    if (!this.test) return null;
    return Array.isArray(this.test) ? this.test : [this.test];
  }

  npmTest() {
    const rules = this.testRules();
    if (!rules) return { code: 1, out: 'npm ERR! Missing script: "test" (this step has no test)' };
    const lines = ['> test', ''];
    let ok = true;
    for (const rule of rules) {
      const full = path.resolve(this.cwd, rule.file);
      const text = this.inside(full) && fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : null;
      const pass = text !== null && text.includes(rule.contains) && !(rule.notContains && text.includes(rule.notContains));
      lines.push(`${pass ? '✓' : '✗'} ${rule.name}`);
      if (!pass) ok = false;
    }
    lines.push('', ok ? `${rules.length} passing` : 'Tests failed.');
    return { code: ok ? 0 : 1, out: lines.join('\n') };
  }

  /** `git bisect run npm test`, done here: test, mark good or bad, until Git names the commit. */
  async bisectRun() {
    if (!this.testRules()) throw new ShellError('This step has no test for `git bisect run npm test`.');
    const out = [];
    for (let i = 0; i < 40; i++) {
      out.push('running  \'npm\' \'test\'');
      const t = this.npmTest();
      out.push(t.out);
      const r = await this.exec(['bisect', t.code === 0 ? 'good' : 'bad'], { cwd: this.cwd });
      if (r.timedOut) return { code: null, timedOut: true, out: 'Stopped: git bisect did not finish in time.' };
      const said = (r.stdout + r.stderr).replace(/\n$/, '');
      out.push(said);
      if (r.code !== 0) return { code: r.code, out: out.join('\n') };
      if (/is the first '?bad'? commit/.test(said)) {
        out.push('bisect found first bad commit');
        return { code: 0, out: out.join('\n') };
      }
    }
    return { code: 1, out: out.join('\n') + '\nbisect run did not finish.' };
  }
}

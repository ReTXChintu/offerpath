// A small Dockerfile parser for the Docker plugin's checks (no Docker needed).
// It follows BuildKit's rules for what a check needs to see:
//   - parser directives (`# syntax=…`, `# escape=…`, `# check=…`) only at the very top;
//   - comments (a line whose first non-blank character is #), also inside a continuation;
//   - line continuations with the escape character (\ by default, ` with `# escape=``);
//   - heredocs (`RUN <<EOF` … `EOF`, `<<-EOF`, quoted delimiters, several per line) for RUN, COPY and ADD;
//   - exec form (a JSON array of strings) vs shell form, and the "looks like exec form but is not JSON" trap;
//   - flags (`FROM --platform`, `COPY --from --chown --chmod --link`, `RUN --mount=…`, HEALTHCHECK options);
//   - stages (`FROM image AS name`), with ARGs before the first FROM allowed.
// Line numbers are 1-based; `lineOffset` shifts them (a file that starts further down the editor's buffer).

export const INSTRUCTIONS = [
  'ADD',
  'ARG',
  'CMD',
  'COPY',
  'ENTRYPOINT',
  'ENV',
  'EXPOSE',
  'FROM',
  'HEALTHCHECK',
  'LABEL',
  'MAINTAINER',
  'ONBUILD',
  'RUN',
  'SHELL',
  'STOPSIGNAL',
  'USER',
  'VOLUME',
  'WORKDIR',
];
const KNOWN = new Set(INSTRUCTIONS);
/** Instructions that take the JSON (exec) form. */
const JSON_FORM = new Set(['RUN', 'CMD', 'ENTRYPOINT', 'SHELL', 'VOLUME', 'COPY', 'ADD']);
const HEREDOC_OK = new Set(['RUN', 'COPY', 'ADD']);
const FLAGGED = new Set(['FROM', 'RUN', 'COPY', 'ADD', 'HEALTHCHECK']);
const DIRECTIVES = new Set(['syntax', 'escape', 'check']);
const HEREDOC = /<<(-?)(["']?)([A-Za-z_][A-Za-z0-9_]*)\2/g;

/** Edit distance, for "did you mean". */
export function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return d[a.length][b.length];
}

export function closest(word, options, max = 2) {
  let best = null;
  let bestD = max + 1;
  for (const o of options) {
    const dd = distance(word.toLowerCase(), String(o).toLowerCase());
    if (dd < bestD) {
      best = o;
      bestD = dd;
    }
  }
  return best;
}

/**
 * Words of a shell-like argument list: whitespace separates, quotes group
 * (and are removed), the escape character keeps the next character.
 */
export function words(text, escape = '\\') {
  const out = [];
  let cur = '';
  let quote = null;
  let has = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === escape && i + 1 < text.length && quote !== "'") {
      cur += text[++i];
      has = true;
    } else if (quote) {
      if (c === quote) quote = null;
      else cur += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      has = true;
    } else if (/\s/.test(c)) {
      if (has) out.push(cur);
      cur = '';
      has = false;
    } else {
      cur += c;
      has = true;
    }
  }
  if (has) out.push(cur);
  return out;
}

/** `key=value,key2=value2` (a --mount flag) as an object; `type` defaults to bind. */
export function parseMount(value) {
  const out = { type: 'bind' };
  for (const part of String(value).split(',')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    if (eq < 0) out[part.trim()] = true;
    else out[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  return out;
}

/** `registry/repo:tag@digest` in parts. */
export function parseImage(ref) {
  const s = String(ref ?? '');
  const at = s.indexOf('@');
  const digest = at >= 0 ? s.slice(at + 1) : null;
  const name = at >= 0 ? s.slice(0, at) : s;
  const slash = name.lastIndexOf('/');
  const colon = name.lastIndexOf(':');
  const tag = colon > slash ? name.slice(colon + 1) : null;
  const repo = colon > slash ? name.slice(0, colon) : name;
  return { ref: s, repo, tag, digest, name: repo.split('/').pop() };
}

/** Leading `--name=value` / `--name` flags of an argument string. */
function takeFlags(rest) {
  const flags = [];
  let s = rest;
  for (;;) {
    const m = /^--([A-Za-z][\w-]*)(?:=("(?:[^"\\]|\\.)*"|'[^']*'|\S*))?(?:\s+|$)/.exec(s);
    if (!m) break;
    let value = m[2] === undefined ? true : m[2];
    if (typeof value === 'string' && /^["'].*["']$/.test(value)) value = value.slice(1, -1);
    flags.push({ name: m[1].toLowerCase(), value });
    s = s.slice(m[0].length);
  }
  return { flags, rest: s };
}

/** `KEY=value KEY2="two words"` or the old `KEY value with spaces`. */
function keyValues(rest, escape) {
  const pairs = [];
  const ws = words(rest, escape);
  if (ws.length && !ws[0].includes('=')) {
    // The old form: one key, the rest of the line is its value.
    const m = /^(\S+)\s+([\s\S]*)$/.exec(rest.trim());
    if (m) pairs.push({ key: m[1], value: words(m[2], escape).join(' '), legacy: true });
    else pairs.push({ key: ws[0], value: '', legacy: true });
    return pairs;
  }
  for (const w of ws) {
    const eq = w.indexOf('=');
    if (eq <= 0) pairs.push({ key: w, value: null });
    else pairs.push({ key: w.slice(0, eq), value: w.slice(eq + 1) });
  }
  return pairs;
}

/** The exec form when `rest` is a JSON array of strings; `looksJson` when it only looks like one. */
function commandForm(rest) {
  const t = rest.trim();
  if (t.startsWith('[')) {
    try {
      const v = JSON.parse(t);
      if (Array.isArray(v) && v.every((x) => typeof x === 'string'))
        return { form: 'exec', json: v, shell: null };
    } catch {
      // Not JSON: Docker runs it as a shell command.
    }
    return { form: 'shell', json: null, shell: t, looksJson: true };
  }
  return { form: 'shell', json: null, shell: t };
}

function detail(ins, escape, errors) {
  const { cmd } = ins;
  let rest = ins.args;
  if (FLAGGED.has(cmd)) {
    const f = takeFlags(rest);
    ins.flags = f.flags;
    rest = f.rest;
  }
  ins.rest = rest;
  const err = (message) => errors.push({ line: ins.line, message });
  if (!rest.trim() && !['HEALTHCHECK'].includes(cmd)) err(`${cmd} needs arguments.`);
  switch (cmd) {
    case 'FROM': {
      const ws = words(rest, escape);
      ins.image = ws[0] ?? '';
      ins.parsedImage = parseImage(ins.image);
      if (ws.length === 3 && ws[1].toLowerCase() === 'as') ins.as = ws[2];
      else if (ws.length !== 1)
        err('FROM takes an image and, optionally, "AS name" (for example: FROM node:22-alpine AS build).');
      break;
    }
    case 'ENV':
    case 'LABEL':
      ins.pairs = keyValues(rest, escape);
      for (const p of ins.pairs)
        if (p.value === null) err(`${cmd} ${p.key} has no value. Write ${p.key}=value.`);
      break;
    case 'ARG':
      ins.pairs = words(rest, escape).map((w) => {
        const eq = w.indexOf('=');
        return eq < 0 ? { key: w, value: null } : { key: w.slice(0, eq), value: w.slice(eq + 1) };
      });
      break;
    case 'EXPOSE':
      ins.ports = words(rest, escape);
      break;
    case 'USER':
    case 'WORKDIR':
    case 'STOPSIGNAL':
      ins.value = words(rest, escape).join(' ');
      break;
    case 'HEALTHCHECK': {
      const w = rest.trim();
      ins.options = Object.fromEntries((ins.flags ?? []).map((f) => [f.name, f.value]));
      if (/^none$/i.test(w)) ins.healthcheck = { none: true };
      else {
        const m = /^cmd\s+([\s\S]+)$/i.exec(w);
        if (!m) err('HEALTHCHECK needs CMD and a command (or NONE).');
        else ins.healthcheck = { none: false, ...commandForm(m[1]) };
      }
      break;
    }
    case 'ONBUILD': {
      const m = /^(\S+)\s*([\s\S]*)$/.exec(rest.trim());
      if (m) {
        ins.inner = { cmd: m[1].toUpperCase(), args: m[2], line: ins.line, endLine: ins.endLine };
        detail(ins.inner, escape, errors);
      }
      break;
    }
    default:
      break;
  }
  if (JSON_FORM.has(cmd)) Object.assign(ins, commandForm(rest));
  if (cmd === 'SHELL' && ins.form !== 'exec')
    err('SHELL must be written as a JSON array, for example ["/bin/sh", "-c"].');
  if (cmd === 'COPY' || cmd === 'ADD') {
    const parts = ins.form === 'exec' ? ins.json : words(rest, escape);
    ins.sources = parts.slice(0, -1);
    ins.dest = parts.at(-1) ?? '';
    if (parts.length < 2) err(`${cmd} needs a source and a destination.`);
  }
  if (cmd === 'RUN') {
    ins.mounts = (ins.flags ?? []).filter((f) => f.name === 'mount').map((f) => parseMount(f.value));
  }
}

/**
 * Parses a Dockerfile. Returns `{ directives, instructions, stages, errors,
 * warnings, escape }`. Each instruction: `{ cmd, line, endLine, args, rest,
 * flags, stage, … }` plus by kind: `form`/`json`/`shell`/`looksJson`, `heredocs`,
 * `mounts`, `image`/`as`, `pairs`, `ports`, `value`, `healthcheck`/`options`,
 * `sources`/`dest`.
 */
export function parseDockerfile(text, { lineOffset = 0 } = {}) {
  const lines = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const directives = {};
  const errors = [];
  const warnings = [];
  const instructions = [];
  let escape = '\\';
  let i = 0;
  for (; i < lines.length; i++) {
    const m = /^\s*#\s*([A-Za-z][\w-]*)\s*=\s*(.*?)\s*$/.exec(lines[i]);
    if (!m || !DIRECTIVES.has(m[1].toLowerCase())) break;
    const key = m[1].toLowerCase();
    if (key in directives) {
      errors.push({ line: i + 1, message: `The parser directive "${key}" appears twice.` });
      break;
    }
    directives[key] = m[2];
  }
  if (directives.escape !== undefined) {
    if (directives.escape === '`' || directives.escape === '\\') escape = directives.escape;
    else errors.push({ line: 1, message: 'The escape directive must be \\ or `.' });
  }
  const continues = (raw) => {
    const t = raw.replace(/[ \t]+$/, '');
    return t.endsWith(escape) ? t.slice(0, -1) : null;
  };

  let cur = null;
  for (; i < lines.length; i++) {
    const raw = lines[i];
    if (cur === null) {
      if (!raw.trim() || /^\s*#/.test(raw)) continue;
      cur = { line: i + 1, text: '' };
    } else if (/^\s*#/.test(raw)) {
      continue;
    } else if (!raw.trim()) {
      warnings.push({ line: i + 1, message: 'An empty line inside a continued instruction.' });
      continue;
    }
    const part = continues(raw);
    if (part !== null && i < lines.length - 1) {
      cur.text += part;
      continue;
    }
    cur.text += part ?? raw;
    if (part !== null)
      warnings.push({ line: i + 1, message: 'The last line ends with a line continuation.' });
    const m = /^\s*(\S+)(?:\s+([\s\S]*))?$/.exec(cur.text);
    const cmd = m[1].toUpperCase();
    const ins = { cmd, word: m[1], line: cur.line, endLine: i + 1, args: (m[2] ?? '').trim() };
    // Heredocs: the lines after the instruction, up to each delimiter, are its bodies.
    if (HEREDOC_OK.has(cmd)) {
      const marks = [...ins.args.matchAll(HEREDOC)];
      if (marks.length) {
        ins.heredocs = [];
        for (const mark of marks) {
          const strip = mark[1] === '-';
          const name = mark[3];
          const body = [];
          let closed = false;
          for (i = i + 1; i < lines.length; i++) {
            const l = strip ? lines[i].replace(/^\t+/, '') : lines[i];
            if (l === name || l.trimEnd() === name) {
              closed = true;
              break;
            }
            body.push(l);
          }
          ins.heredocs.push({ name, body: body.join('\n'), quoted: Boolean(mark[2]) });
          if (!closed) {
            errors.push({
              line: ins.line,
              message: `The heredoc <<${name} is never closed. Add a line with just ${name} after its body.`,
            });
            break;
          }
        }
        ins.endLine = Math.min(i + 1, lines.length);
      }
    }
    if (!KNOWN.has(cmd)) {
      const guess = closest(cmd, INSTRUCTIONS);
      errors.push({
        line: ins.line,
        message: `Unknown instruction "${m[1]}".${guess ? ` Did you mean ${guess}?` : ''}`,
      });
    } else {
      detail(ins, escape, errors);
    }
    instructions.push(ins);
    cur = null;
  }

  // Stages.
  const stages = [];
  const globalArgs = [];
  for (const ins of instructions) {
    if (ins.cmd === 'FROM') {
      stages.push({
        index: stages.length,
        name: ins.as ? ins.as.toLowerCase() : null,
        image: ins.image,
        parsedImage: ins.parsedImage,
        line: ins.line,
        from: ins,
        instructions: [],
      });
      ins.stage = stages.length - 1;
    } else if (!stages.length) {
      if (ins.cmd === 'ARG') globalArgs.push(ins);
      else if (KNOWN.has(ins.cmd))
        errors.push({
          line: ins.line,
          message: `${ins.cmd} comes before FROM. Only ARG may come before the first FROM.`,
        });
    } else {
      ins.stage = stages.length - 1;
      stages.at(-1).instructions.push(ins);
    }
  }
  if (!stages.length && instructions.length)
    errors.push({ line: instructions[0].line, message: 'There is no FROM: every Dockerfile starts from an image.' });
  const names = new Set();
  for (const s of stages) {
    if (!s.name) continue;
    if (names.has(s.name)) errors.push({ line: s.line, message: `Two stages are called "${s.name}".` });
    names.add(s.name);
  }
  for (const s of stages) {
    // A stage may build on an earlier one: FROM build AS test.
    const earlier = stages.slice(0, s.index).find((p) => p.name && p.name === s.image.toLowerCase());
    if (earlier) s.fromStage = earlier.index;
    for (const ins of s.instructions) {
      if (ins.cmd !== 'COPY' && ins.cmd !== 'ADD') continue;
      const from = ins.flags?.find((f) => f.name === 'from')?.value;
      if (from === undefined) continue;
      const byName = stages.find((p) => p.name && p.name === String(from).toLowerCase());
      if (byName) ins.fromStage = byName.index;
      else if (/^\d+$/.test(String(from))) ins.fromStage = Number(from);
      else ins.fromImage = String(from);
      if (ins.fromStage !== undefined && ins.fromStage >= s.index)
        errors.push({
          line: ins.line,
          message: `COPY --from=${from} points at this stage or a later one. It can only copy from an earlier stage.`,
        });
    }
  }

  const shift = (o) => {
    if (o && typeof o.line === 'number') o.line += lineOffset;
    if (o && typeof o.endLine === 'number') o.endLine += lineOffset;
  };
  if (lineOffset) {
    for (const ins of instructions) {
      shift(ins);
      if (ins.inner) shift(ins.inner);
    }
    for (const s of stages) s.line += lineOffset;
    for (const e of [...errors, ...warnings]) e.line += lineOffset;
  }
  errors.sort((a, b) => a.line - b.line);
  return { directives, escape, instructions, stages, globalArgs, errors, warnings };
}

// ---- Helpers the checks use ------------------------------------------------

/** One flag's value (`true` for a bare flag), or undefined. */
export const flag = (ins, name) => ins?.flags?.find((f) => f.name === name)?.value;

/** The command text of a RUN, CMD, ENTRYPOINT or HEALTHCHECK, with heredoc bodies. */
export function commandText(ins) {
  if (!ins) return '';
  const hc = ins.healthcheck;
  const base = hc
    ? (hc.json?.join(' ') ?? hc.shell ?? '')
    : (ins.json?.join(' ') ?? ins.shell ?? ins.rest ?? '');
  const docs = (ins.heredocs ?? []).map((h) => h.body).join('\n');
  return docs ? `${base}\n${docs}` : base;
}

export const isRoot = (user) => /^(root|0)(:.*)?$/i.test(String(user ?? '').trim());

/** The final stage (the image you ship), or null. */
export const finalStage = (df) => df?.stages.at(-1) ?? null;

/** Instructions of one kind in a stage (the final one by default). */
export const all = (stage, cmd) => (stage?.instructions ?? []).filter((i) => i.cmd === cmd);
export const last = (stage, cmd) => all(stage, cmd).at(-1) ?? null;

/** The user the final stage's CMD runs as: its last USER, or root. */
export function runtimeUser(df) {
  const s = finalStage(df);
  const u = last(s, 'USER');
  return u ? u.value : 'root';
}

/** A base image tag that changes under you: none, or `latest`. */
export const floatingTag = (img) => !img.digest && (!img.tag || img.tag === 'latest');

const resolve = (base, p) => {
  const parts = (String(p).startsWith('/') ? [] : base.split('/')).concat(String(p).split('/'));
  const out = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return '/' + out.join('/');
};

/** The WORKDIR in effect at an instruction of a stage ('/' before any). */
export function workdirAt(stage, ins) {
  let wd = '/';
  for (const i of stage?.instructions ?? []) {
    if (i === ins) break;
    if (i.cmd === 'WORKDIR') wd = resolve(wd, i.value);
  }
  return wd;
}

/** A COPY's destination as an absolute path. */
export const destOf = (stage, ins) => resolve(workdirAt(stage, ins), ins.dest ?? '.');

/** A path made absolute and clean: "app/dist/" → "/app/dist". */
export const absPath = (p) => resolve('/', p);

/** RUN instructions of a stage whose command matches `re`. */
export const runs = (stage, re) => all(stage, 'RUN').filter((i) => re.test(commandText(i)));

/** Where an instruction sits in its stage (-1 when absent), for "A before B" checks. */
export const pos = (stage, ins) => (ins ? (stage?.instructions ?? []).indexOf(ins) : -1);

/** The ENV values a stage sets, last one wins: `{ NODE_ENV: 'production' }`. */
export function envOf(stage) {
  const out = {};
  for (const i of all(stage, 'ENV')) for (const p of i.pairs ?? []) out[p.key] = p.value;
  return out;
}

/** COPY --from lines of a stage, with absolute sources and destination. */
export function copiesFrom(stage) {
  return all(stage, 'COPY')
    .filter((c) => c.fromStage !== undefined || c.fromImage !== undefined)
    .map((c) => ({ ins: c, from: c.fromStage, sources: c.sources.map(absPath), dest: destOf(stage, c) }));
}

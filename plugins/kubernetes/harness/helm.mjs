// A small `helm template`: the parts of Go templates and Sprig that charts use
// every day. Actions with {{- trimming -}}, if / else if / else, with, range,
// define and include, variables, pipelines, .Values, .Release, .Chart and
// .Capabilities.KubeVersion, and the functions in FUNCTIONS below. Errors name
// the template file and the learner's line.
import { closest } from './schema.mjs';
import { readYaml, toYaml as yaml } from './yaml.mjs';

class HelmError extends Error {
  constructor(message, line) {
    super(message);
    this.line = line;
  }
}
const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const empty = (v) => v === undefined || v === null || v === false || v === '' || v === 0 || (Array.isArray(v) && !v.length) || (isMap(v) && !Object.keys(v).length);
const str = (v) => (v === undefined || v === null ? '' : typeof v === 'string' ? v : isMap(v) ? `map[${Object.keys(v).sort().map((k) => `${k}:${str(v[k])}`).join(' ')}]` : Array.isArray(v) ? `[${v.map(str).join(' ')}]` : String(v));
const quoted = (v) => JSON.stringify(str(v));
const indent = (n, s) => str(s).split('\n').map((l) => ' '.repeat(n) + l).join('\n');
const compare = (a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : str(a) < str(b) ? -1 : str(a) > str(b) ? 1 : 0);

const FUNCTIONS = {
  default: (d, v) => (empty(v) ? d : v),
  quote: (...v) => v.filter((x) => x !== undefined && x !== null).map(quoted).join(' '),
  squote: (...v) => v.map((x) => `'${str(x)}'`).join(' '),
  upper: (s) => str(s).toUpperCase(),
  lower: (s) => str(s).toLowerCase(),
  title: (s) => str(s).replace(/\b\w/g, (c) => c.toUpperCase()),
  trim: (s) => str(s).trim(),
  trimSuffix: (x, s) => (str(s).endsWith(x) ? str(s).slice(0, -x.length) : str(s)),
  trimPrefix: (x, s) => (str(s).startsWith(x) ? str(s).slice(x.length) : str(s)),
  trunc: (n, s) => (n < 0 ? str(s).slice(n) : str(s).slice(0, n)),
  replace: (a, b, s) => str(s).split(a).join(b),
  contains: (x, s) => str(s).includes(x),
  hasPrefix: (x, s) => str(s).startsWith(x),
  hasSuffix: (x, s) => str(s).endsWith(x),
  indent,
  nindent: (n, s) => `\n${indent(n, s)}`,
  toYaml: (v) => yaml(v ?? null).replace(/\n$/, ''),
  toJson: (v) => JSON.stringify(v ?? null),
  toString: str,
  int: (v) => Math.trunc(Number(v) || 0),
  b64enc: (s) => Buffer.from(str(s)).toString('base64'),
  b64dec: (s) => Buffer.from(str(s), 'base64').toString('utf8'),
  sha256sum: (s) => { let h = 0x811c9dc5; for (const c of str(s)) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0; return h.toString(16).padStart(8, '0').repeat(8); },
  eq: (a, ...b) => b.some((x) => a === x),
  ne: (a, b) => a !== b,
  lt: (a, b) => compare(a, b) < 0,
  le: (a, b) => compare(a, b) <= 0,
  gt: (a, b) => compare(a, b) > 0,
  ge: (a, b) => compare(a, b) >= 0,
  not: (v) => empty(v),
  and: (...v) => v.find(empty) ?? (v.some((x) => empty(x)) ? v.find((x) => empty(x)) : v.at(-1)),
  or: (...v) => v.find((x) => !empty(x)) ?? v.at(-1),
  add: (...v) => v.reduce((a, b) => a + Number(b), 0),
  sub: (a, b) => a - b,
  mul: (...v) => v.reduce((a, b) => a * Number(b), 1),
  len: (v) => (isMap(v) ? Object.keys(v).length : (v?.length ?? 0)),
  list: (...v) => v,
  dict: (...v) => Object.fromEntries(Array.from({ length: v.length / 2 }, (_, i) => [v[2 * i], v[2 * i + 1]])),
  hasKey: (m, k) => isMap(m) && Object.hasOwn(m, k),
  index: (v, ...k) => k.reduce((o, x) => o?.[x], v),
  join: (sep, v) => (v ?? []).map(str).join(sep),
  ternary: (a, b, c) => (empty(c) ? b : a),
  empty: (v) => empty(v),
  coalesce: (...v) => v.find((x) => !empty(x)),
  printf: (f, ...v) => str(f).replace(/%[svdqt%]/g, (m) => (m === '%%' ? '%' : m === '%q' ? quoted(v.shift()) : str(v.shift()))),
  print: (...v) => v.map(str).join(''),
  merge: (...v) => Object.assign({}, ...v.reverse()),
};

// ---- Reading templates -----------------------------------------------------

/** Text and actions, with {{- and -}} trimming applied. */
function lex(file, text, offset) {
  const out = [];
  let at = 0;
  const lineOf = (i) => offset + text.slice(0, i).split('\n').length;
  while (true) {
    const open = text.indexOf('{{', at);
    if (open < 0) break;
    const trimLeft = /^\{\{-\s/.test(text.slice(open, open + 4));
    let body = text.slice(at, open);
    if (trimLeft) body = body.replace(/\s+$/, '');
    out.push({ text: body });
    let i = open + (trimLeft ? 3 : 2);
    const start = i;
    let quote = null;
    const comment = /^\s*\/\*/.test(text.slice(i));
    while (i < text.length) {
      if (comment ? text.startsWith('*/', i) : false) {
        i = text.indexOf('}}', i);
        break;
      }
      const c = text[i];
      if (!comment) {
        if (quote) {
          if (c === '\\' && quote === '"') i++;
          else if (c === quote) quote = null;
        } else if (c === '"' || c === '`') quote = c;
        else if (text.startsWith('}}', i)) break;
      }
      i++;
    }
    if (i < 0 || i >= text.length) throw new HelmError(`parse error at (${file}:${lineOf(open) - offset}): unclosed action`, lineOf(open));
    let inner = text.slice(start, i);
    at = i + 2;
    if (/\s-$/.test(inner)) {
      inner = inner.replace(/\s-$/, '');
      const rest = /^\s+/.exec(text.slice(at));
      if (rest) at += rest[0].length;
    }
    if (!comment) out.push({ action: inner.trim(), line: lineOf(open) });
  }
  out.push({ text: text.slice(at) });
  return out;
}

function tokens(src, fail) {
  const out = [];
  const re = /\s*(?:("(?:\\.|[^"\\])*"|`[^`]*`)|(-?\d+(?:\.\d+)?)(?![\w.])|(:=|=|\||\(|\)|,)|(\$?[\w]*(?:\.[\w]+)+|\$[\w]*|\.|[A-Za-z_]\w*))/y;
  let i = 0;
  while (i < src.length) {
    if (!src.slice(i).trim()) break;
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) fail(`unexpected ${JSON.stringify(src.slice(i).trim()[0])} in command`);
    const spaced = /^\s/.test(m[0]) || i === 0;
    i = re.lastIndex;
    if (m[1] !== undefined) out.push({ t: 'value', v: m[1][0] === '`' ? m[1].slice(1, -1) : JSON.parse(m[1]) });
    else if (m[2] !== undefined) out.push({ t: 'value', v: Number(m[2]) });
    else if (m[3]) out.push({ t: m[3], spaced });
    else if (['true', 'false', 'nil'].includes(m[4])) out.push({ t: 'value', v: { true: true, false: false, nil: null }[m[4]] });
    else if (m[4][0] === '.' || m[4][0] === '$') out.push({ t: 'path', v: m[4], spaced });
    else out.push({ t: 'name', v: m[4] });
  }
  return out;
}

/** A pipeline: commands, each a list of operands, the result of one the last argument of the next. */
function pipeline(list, fail) {
  let i = 0;
  const pipe = () => {
    const commands = [];
    let current = [];
    while (i < list.length && list[i].t !== ')') {
      const k = list[i];
      if (k.t === '|') {
        if (!current.length) fail('missing value for command');
        commands.push(current);
        current = [];
        i++;
      } else if (k.t === '(') {
        i++;
        const inner = pipe();
        if (list[i]?.t !== ')') fail('unclosed left paren');
        i++;
        let node = { t: 'pipe', v: inner };
        if (list[i]?.t === 'path' && list[i].v[0] === '.' && list[i].v.length > 1 && !list[i].spaced) node = { t: 'field', of: node, v: list[i++].v };
        current.push(node);
      } else {
        current.push(k);
        i++;
      }
    }
    if (!current.length) fail('missing value for command');
    commands.push(current);
    return commands;
  };
  const p = pipe();
  if (i < list.length) fail('unexpected right paren');
  return p;
}

function parse(file, text, offset, defines) {
  const items = lex(file, text, offset);
  let i = 0;
  const block = (ends) => {
    const nodes = [];
    while (i < items.length) {
      const it = items[i++];
      if (it.text !== undefined) {
        if (it.text) nodes.push({ kind: 'text', text: it.text });
        continue;
      }
      const fail = (m) => {
        throw new HelmError(`parse error at (${file}:${it.line - offset}): ${m}`, it.line);
      };
      const word = /^(if|else|end|with|range|define|template|block)\b\s*([\s\S]*)$/.exec(it.action);
      const expr = (src) => pipeline(tokens(src, fail), fail);
      if (!word) {
        const set = /^(\$\w+)\s*(:?=)\s*([\s\S]+)$/.exec(it.action);
        if (set) nodes.push({ kind: 'set', name: set[1], declare: set[2] === ':=', expr: expr(set[3]), line: it.line, src: set[3] });
        else nodes.push({ kind: 'print', expr: expr(it.action), line: it.line, src: it.action });
        continue;
      }
      const [, key, rest] = word;
      if (key === 'end' || key === 'else') {
        if (!ends) fail(`unexpected {{${key}}}`);
        return { nodes, stop: key, rest, line: it.line };
      }
      if (key === 'template') {
        const m = /^"([^"]+)"\s*([\s\S]*)$/.exec(rest);
        if (!m) fail('unexpected token in template clause');
        nodes.push({ kind: 'print', expr: expr(`include "${m[1]}" ${m[2] || '.'}`), line: it.line, src: it.action });
        continue;
      }
      if (key === 'define') {
        const m = /^"([^"]+)"$/.exec(rest.trim());
        if (!m) fail('unexpected token in define clause');
        const b = block(true);
        if (b?.stop !== 'end') throw new HelmError(`parse error at (${file}:${it.line - offset}): unexpected EOF: {{define}} has no {{end}}`, it.line);
        defines.set(m[1], { nodes: b.nodes, file, offset });
        continue;
      }
      const node = { kind: key, line: it.line, src: rest, body: null, otherwise: [] };
      let head = rest;
      const vars = key === 'range' ? /^(\$\w+)(?:\s*,\s*(\$\w+))?\s*:=\s*([\s\S]+)$/.exec(rest) : /^(\$\w+)()\s*:=\s*([\s\S]+)$/.exec(rest);
      if (vars) {
        node.vars = [vars[1], vars[2]].filter(Boolean);
        head = vars[3];
      }
      if (!head.trim()) fail(`missing value for ${key}`);
      node.expr = expr(head);
      let b = block(true);
      node.body = b?.nodes;
      let target = node;
      while (b?.stop === 'else') {
        const elseIf = /^if\s+([\s\S]+)$/.exec(b.rest);
        if (elseIf) {
          const next = { kind: 'if', line: b.line, src: elseIf[1], expr: expr(elseIf[1]), otherwise: [] };
          target.otherwise = [next];
          b = block(true);
          next.body = b?.nodes;
          target = next;
        } else {
          b = block(true);
          target.otherwise = b?.nodes ?? [];
        }
      }
      if (b?.stop !== 'end') throw new HelmError(`parse error at (${file}:${it.line - offset}): unexpected EOF: {{${key}}} has no {{end}}`, it.line);
      nodes.push(node);
    }
    return ends ? null : { nodes };
  };
  return block(false).nodes;
}

// ---- Running them ----------------------------------------------------------

function run(nodes, root, defines, file, offset) {
  const evaluate = (nodes, dot, scope, where) => {
    let out = '';
    const fail = (node, message) => {
      throw new HelmError(`template: ${where.file}:${node.line - where.offset}: executing "${where.file}" at <${node.src}>: ${message}`, node.line);
    };
    const value = (node, pipe, dot) => {
      let last;
      for (const [n, command] of pipe.entries()) {
        const operand = (o) => {
          if (o.t === 'value') return o.v;
          if (o.t === 'pipe') return value(node, o.v, dot);
          if (o.t === 'field') return walk(operand(o.of), o.v.split('.').filter(Boolean), node, o.v);
          if (o.t === 'path') {
            const parts = o.v.split('.');
            const head = parts.shift();
            const rest = parts.filter(Boolean);
            if (head === '') return walk(dot, rest, node, o.v);
            if (!scope.has(head)) fail(node, `undefined variable "${head}"`);
            return walk(scope.get(head), rest, node, o.v);
          }
          return call(o.v, []);
        };
        const call = (name, args) => {
          if (name === 'include') {
            const def = defines.get(args[0]);
            if (!def) {
              const guess = closest(String(args[0]), [...defines.keys()]);
              fail(node, `error calling include: template: no template "${args[0]}" associated with template "gotpl"${guess ? ` (did you mean "${guess}"?)` : ''}`);
            }
            return evaluate(def.nodes, args[1], new Map([['$', args[1]]]), def);
          }
          if (name === 'required') {
            if (args[1] === undefined || args[1] === null || args[1] === '') fail(node, `error calling required: ${args[0]}`);
            return args[1];
          }
          if (name === 'fail') fail(node, `error calling fail: ${args[0]}`);
          const f = FUNCTIONS[name];
          if (!f) {
            const guess = closest(name, [...Object.keys(FUNCTIONS), 'include', 'required']);
            throw new HelmError(`parse error at (${where.file}:${node.line - where.offset}): function "${name}" not defined${guess ? ` (did you mean "${guess}"?)` : ' (or not in this lab)'}`, node.line);
          }
          return f(...args);
        };
        const [first, ...rest] = command;
        const args = rest.map(operand);
        if (n > 0) args.push(last);
        if (first.t === 'name') last = call(first.v, args);
        else {
          if (args.length) fail(node, `can't give argument to non-function ${first.v ?? ''}`);
          last = operand(first);
        }
      }
      return last;
    };
    const walk = (v, keys, node, text) => {
      for (const [i, k] of keys.entries()) {
        if (v === undefined || v === null) {
          if (i === 0) return undefined;
          fail(node, `nil pointer evaluating interface {}.${k}`);
        }
        if (!isMap(v)) fail(node, `can't evaluate field ${k} in type ${typeof v === 'string' ? 'string' : typeof v} (${text})`);
        v = v[k];
      }
      return v;
    };
    for (const node of nodes) {
      if (node.kind === 'text') out += node.text;
      else if (node.kind === 'print') out += str(value(node, node.expr, dot));
      else if (node.kind === 'set') scope.set(node.name, value(node, node.expr, dot));
      else {
        const v = value(node, node.expr, dot);
        const inner = new Map(scope);
        const keep = () => {
          for (const k of scope.keys()) if (inner.has(k)) scope.set(k, inner.get(k));
        };
        if (node.kind === 'if') {
          if (node.vars) inner.set(node.vars[0], v);
          out += evaluate(empty(v) ? node.otherwise : node.body, dot, inner, where);
          keep();
        } else if (node.kind === 'with') {
          if (node.vars) inner.set(node.vars[0], v);
          out += empty(v) ? evaluate(node.otherwise, dot, inner, where) : evaluate(node.body, v, inner, where);
        } else {
          const list = isMap(v) ? Object.keys(v).sort().map((k) => [k, v[k]]) : typeof v === 'number' ? Array.from({ length: v }, (_, i) => [i, i]) : (v ?? []).map((x, i) => [i, x]);
          if (!list.length) out += evaluate(node.otherwise, dot, inner, where);
          for (const [k, x] of list) {
            const loop = new Map(scope);
            if (node.vars?.length === 2) {
              loop.set(node.vars[0], k);
              loop.set(node.vars[1], x);
            } else if (node.vars) loop.set(node.vars[0], x);
            out += evaluate(node.body, x, loop, where);
          }
        }
      }
    }
    return out;
  };
  return evaluate(nodes, root, new Map([['$', root]]), { file, offset });
}

const mergeValues = (a, b) => {
  if (!isMap(a) || !isMap(b)) return b;
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) if (v === null) delete out[k]; else out[k] = k in a ? mergeValues(a[k], v) : v;
  return out;
};
/** `--set a.b=c` as an object: numbers and booleans are read as such. */
function setValues(set) {
  let out = {};
  for (const [path, v] of Object.entries(set)) out = mergeValues(out, path.split('.').reverse().reduce((x, k) => ({ [k]: x }), v));
  return out;
}

/**
 * `helm template <release> . -f <values> --set k=v` over a chart in `files`
 * (`Chart.yaml`, `values.yaml`, `templates/…`, below `dir` when it is set).
 * Returns `{ text, manifests: { file: text } }` or `{ error: { message, line } }`.
 */
export function helmTemplate(files, release, { dir = '', values = [], set = {}, namespace = 'default' } = {}) {
  const pre = dir ? `${dir.replace(/\/$/, '')}/` : '';
  const file = (name) => files[`${pre}${name}`];
  try {
    const readMap = (name, required) => {
      const f = file(name) ?? files[name];
      if (!f) {
        if (required) throw new HelmError(name === 'Chart.yaml' ? 'Chart.yaml file is missing' : `open ${name}: no such file or directory`);
        return { data: {} };
      }
      const { docs, error } = readYaml(f.text, { offset: f.offset });
      if (error) throw new HelmError(`failed to parse ${name}: error converting YAML to JSON: yaml: ${error.message}`, error.line);
      if (docs[0] && !isMap(docs[0].data)) throw new HelmError(`failed to parse ${name}: it is not a map of keys`, f.offset + 1);
      return { data: docs[0]?.data ?? {}, doc: docs[0] };
    };
    const chart = readMap('Chart.yaml', true);
    for (const k of ['name', 'version']) if (!chart.data[k]) throw new HelmError(`validation: chart.metadata.${k} is required`, chart.doc?.line([]) ?? null);
    let all = readMap('values.yaml').data;
    for (const v of values) all = mergeValues(all, readMap(v, true).data);
    all = mergeValues(all, setValues(set));
    const c = chart.data;
    const context = {
      Values: all,
      Release: { Name: release, Namespace: namespace, Service: 'Helm', IsInstall: true, IsUpgrade: false, Revision: 1 },
      Chart: { Name: c.name, Version: c.version, AppVersion: c.appVersion === undefined ? undefined : String(c.appVersion), Description: c.description, Type: c.type },
      Capabilities: { KubeVersion: { Version: 'v1.37.4', Major: '1', Minor: '37' } },
      Template: {},
    };
    const defines = new Map();
    const templates = Object.keys(files).filter((n) => n.startsWith(`${pre}templates/`)).sort((a, b) => Number(!/\/_/.test(a)) - Number(!/\/_/.test(b)) || (a < b ? -1 : 1));
    const parsed = templates.map((n) => {
      const f = files[n];
      const name = `${c.name}/${n.slice(pre.length)}`;
      return { n, name, f, nodes: parse(name, f.text, f.offset, defines) };
    });
    const manifests = {};
    for (const p of parsed) {
      if (/\/_/.test(p.n) || /NOTES\.txt$/.test(p.n)) continue;
      const text = run(p.nodes, { ...context, Template: { Name: p.name, BasePath: `${c.name}/templates` } }, defines, p.name, p.f.offset);
      if (!text.trim()) continue;
      const { error } = readYaml(text);
      if (error) {
        const shown = text.split('\n')[error.line - 1]?.trim();
        throw new HelmError(`YAML parse error on ${p.name}: error converting YAML to JSON: yaml: line ${error.line} of the rendered file: ${error.message}${shown ? ` (it reads: ${shown})` : ''}`, null);
      }
      manifests[p.name] = text;
    }
    return { manifests, values: all, text: Object.entries(manifests).map(([n, t]) => `---\n# Source: ${n}\n${t.replace(/^\n+/, '').replace(/^---\n/, '')}`).join('\n') };
  } catch (e) {
    if (e instanceof HelmError) return { error: { message: `Error: ${e.message}`, line: e.line ?? null } };
    throw e;
  }
}

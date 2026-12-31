// A small Bicep compiler for the lab: it parses a .bicep file, works its
// expressions out, and gives the resources a deployment would ask Azure for,
// so checks judge the result and not the text.
//
//   const d = compileBicep(text, { params: { env: 'dev' } });
//   d.ok ? d.resources.find((r) => r.type === 'Microsoft.Storage/storageAccounts').body.sku.name
//        : d.errors                                  // [{ line, message }]
//
// Microsoft's own CLI is one 128 MB program per operating system, which would
// make this pack a hundred times bigger. So this reads the language the lessons
// use: targetScope, param, var, resource (existing, if, for, parent, scope,
// nested), module (its parameters only), output, decorators, string
// interpolation, the operators, lambdas and the common functions.
// Not here: type checks of resource properties (a wrong property name is not
// noticed; the CLI warns), user-defined types and functions, imports, .bicepparam.
// Every solution in the plugin was also compiled with Microsoft's CLI.
import { createHash } from 'node:crypto';

import { GROUP, SUBSCRIPTION, TENANT } from './cloud.mjs';

export class BicepError extends Error {
  constructor(message, line) {
    super(message);
    this.name = 'BicepError';
    this.line = line;
  }
}

// ---- Text to tokens ----------------------------------------------------------

function tokenize(text) {
  const out = [];
  let i = 0;
  let line = 1;
  const push = (t, v, more) => out.push({ t, v, line, ...more });
  /** Reads a '…' string from after its quote: parts are texts and the sources of ${…}. */
  function string() {
    const from = line;
    const parts = [];
    let s = '';
    for (;;) {
      const c = text[i];
      if (c === undefined || c === '\n') throw new BicepError('This string has no closing quote (\').', from);
      if (c === "'") {
        i++;
        parts.push(s);
        return parts;
      }
      if (c === '\\') {
        const n = text[i + 1];
        const plain = { n: '\n', r: '\r', t: '\t', "'": "'", '\\': '\\', $: '$' }[n];
        if (plain === undefined) throw new BicepError(`"\\${n}" is not an escape Bicep knows. Known: \\\\ \\' \\n \\r \\t \\$.`, from);
        s += plain;
        i += 2;
      } else if (c === '$' && text[i + 1] === '{') {
        parts.push(s);
        s = '';
        i += 2;
        const inner = [];
        let depth = 0;
        for (;;) {
          if (text[i] === undefined || text[i] === '\n') throw new BicepError('A "${" in this string has no "}".', from);
          if (text[i] === '}' && depth === 0) break;
          const tok = next();
          if (!tok) continue;
          if (tok.v === '{') depth++;
          if (tok.v === '}') depth--;
          inner.push(tok);
        }
        i++;
        parts.push(inner);
      } else {
        s += c;
        i++;
      }
    }
  }
  /** One token, or null for blanks and comments. */
  function next() {
    const rest = text.slice(i, i + 400);
    const blank = /^[ \t\r]+/.exec(rest);
    if (blank) {
      i += blank[0].length;
      return null;
    }
    if (rest.startsWith('//') || rest.startsWith('#')) {
      while (i < text.length && text[i] !== '\n') i++;
      return null;
    }
    if (rest.startsWith('/*')) {
      const end = text.indexOf('*/', i);
      if (end < 0) throw new BicepError('This comment has no "*/".', line);
      line += text.slice(i, end).split('\n').length - 1;
      i = end + 2;
      return null;
    }
    if (rest.startsWith("'''")) {
      const end = text.indexOf("'''", i + 3);
      if (end < 0) throw new BicepError("This multi-line string has no closing '''.", line);
      const tok = { t: 'str', v: [text.slice(i + 3, end).replace(/^\r?\n/, '')], line };
      line += text.slice(i, end).split('\n').length - 1;
      i = end + 3;
      return tok;
    }
    if (rest[0] === "'") {
      const tok = { t: 'str', v: null, line };
      i++;
      tok.v = string();
      return tok;
    }
    if (rest[0] === '"') throw new BicepError('Bicep strings use single quotes (\'), not double quotes.', line);
    const m = /^(?:(\d+)|([A-Za-z_]\w*)|(\?\?|\.\?|=>|==|!=|=~|!~|<=|>=|&&|\|\||::|\.\.\.|[@{}()[\].,:?=<>!+\-*/%|\n]))/.exec(rest);
    if (!m) throw new BicepError(`"${rest[0]}" is not expected here.`, line);
    i += m[0].length;
    const tok = { t: m[1] ? 'num' : m[2] ? 'id' : m[0] === '\n' ? 'nl' : 'op', v: m[1] ? Number(m[1]) : m[0], line };
    if (tok.t === 'nl') line++;
    return tok;
  }
  while (i < text.length) {
    const tok = next();
    if (tok) out.push(tok);
  }
  push('nl', '\n');
  push('end', 'the end of the file');
  return out;
}

// ---- Tokens to a tree --------------------------------------------------------

function parse(toks) {
  let i = 0;
  const peek = (k = 0) => toks[Math.min(i + k, toks.length - 1)];
  const is = (v) => (peek().t === 'op' || peek().t === 'nl') && peek().v === v;
  const isId = (v) => peek().t === 'id' && (v === undefined || peek().v === v);
  const eat = (v) => (is(v) ? toks[i++] : null);
  const shown = (tok) => (tok.t === 'nl' ? 'the end of the line' : tok.t === 'str' ? 'a string' : tok.t === 'end' ? tok.v : `"${tok.v}"`);
  const bad = (message) => {
    throw new BicepError(message, peek().line);
  };
  const need = (v, after) => eat(v) ?? bad(`Expected "${v}"${after ? ` ${after}` : ''}, found ${shown(peek())}.`);
  const name = (what) => (isId() ? toks[i++].v : bad(`Expected ${what}, found ${shown(peek())}.`));
  const blank = () => {
    while (eat('\n'));
  };
  const noBreak = () => is('\n') && bad('Bicep has no comma at the end of a line. Leave it out: a new line is enough.');

  const text = (tok) => {
    const parts = tok.v.map((p) => (typeof p === 'string' ? p : parse([...p, { t: 'nl', v: '\n', line: tok.line }, { t: 'end', v: 'the end of the string', line: tok.line }]).only()));
    return { k: 'str', parts, line: tok.line };
  };
  function object() {
    const line = need('{').line;
    const props = [];
    blank();
    while (!eat('}')) {
      const tok = peek();
      if (eat('...')) props.push({ spread: ternary(), line: tok.line });
      else {
        let key;
        if (tok.t === 'str') key = text(toks[i++]);
        else if (tok.t === 'id') key = { k: 'str', parts: [toks[i++].v], line: tok.line };
        else bad(`Expected a property name, found ${shown(tok)}.`);
        need(':', `after the property "${typeof key.parts[0] === 'string' ? key.parts[0] : ''}"`);
        props.push({ key, value: value(), line: tok.line });
      }
      if (eat(',')) noBreak();
      else if (!is('}')) need('\n', 'after a property (one property per line)');
      blank();
    }
    return { k: 'obj', props, line };
  }
  /** `[for x in xs: body]`, `[for (x, i) in xs: body]`, after the "[". */
  function loop() {
    const line = peek().line;
    i++;
    let item;
    let index = null;
    if (eat('(')) {
      item = name('a name for the item');
      need(',');
      index = name('a name for the index');
      need(')');
    } else item = name('a name for the item');
    if (!isId('in')) bad(`Expected "in", found ${shown(peek())}.`);
    i++;
    const list = ternary();
    need(':', 'after the list of a loop');
    const body = value();
    blank();
    need(']', 'at the end of the loop');
    return { k: 'for', item, index, list, body, line };
  }
  function array() {
    const line = need('[').line;
    if (isId('for')) return loop();
    const items = [];
    blank();
    while (!eat(']')) {
      items.push(eat('...') ? { spread: ternary() } : ternary());
      if (eat(',')) noBreak();
      else if (!is(']')) need('\n', 'between the items of an array');
      blank();
    }
    return { k: 'arr', items, line };
  }
  /** What may stand after "=": an expression, a loop, or `if (condition) { … }`. */
  function value() {
    if (isId('if') && peek(1).v === '(') {
      const line = toks[i++].line;
      need('(');
      const cond = ternary();
      need(')');
      return { k: 'if', cond, body: object(), line };
    }
    return ternary();
  }
  function primary() {
    const tok = peek();
    if (tok.t === 'num') return i++, { k: 'lit', v: tok.v, line: tok.line };
    if (tok.t === 'str') return i++, text(tok);
    if (is('{')) return object();
    if (is('[')) return array();
    if (eat('(')) {
      const at = i;
      // A lambda with several parameters: (a, b) => …
      const params = [];
      while (isId()) {
        params.push(toks[i++].v);
        if (!eat(',')) break;
      }
      if (eat(')') && eat('=>')) return { k: 'fn', params, body: ternary(), line: tok.line };
      i = at;
      const e = ternary();
      need(')');
      return e;
    }
    if (tok.t !== 'id') bad(`Expected a value, found ${shown(tok)}.`);
    i++;
    if (tok.v === 'true' || tok.v === 'false') return { k: 'lit', v: tok.v === 'true', line: tok.line };
    if (tok.v === 'null') return { k: 'lit', v: null, line: tok.line };
    if (eat('=>')) return { k: 'fn', params: [tok.v], body: ternary(), line: tok.line };
    if (is('(')) return { k: 'call', fn: tok.v, args: args(), line: tok.line };
    return { k: 'ref', name: tok.v, line: tok.line };
  }
  function args() {
    need('(');
    const out = [];
    blank();
    while (!eat(')')) {
      out.push(ternary());
      blank();
      if (!eat(',') && !is(')')) need(')', 'after the arguments');
      blank();
    }
    return out;
  }
  function postfix() {
    let e = primary();
    for (;;) {
      const line = peek().line;
      if (eat('.') || is('.?')) {
        const safe = Boolean(eat('.?'));
        const prop = name('a property name');
        e = is('(') ? { k: 'method', of: e, fn: prop, args: args(), line } : { k: 'prop', of: e, prop, safe, line };
      } else if (eat('::')) e = { k: 'nested', of: e, name: name('a nested resource'), line };
      else if (eat('[')) {
        eat('?');
        const at = ternary();
        need(']');
        e = { k: 'at', of: e, at, line };
      } else if (is('!') && peek(1).v !== '=') {
        i++;
      } else return e;
    }
  }
  const unary = () => {
    const line = peek().line;
    if (eat('!')) return { k: 'not', e: unary(), line };
    if (eat('-')) return { k: 'neg', e: unary(), line };
    return postfix();
  };
  const LEVELS = [['??'], ['||'], ['&&'], ['==', '!=', '=~', '!~'], ['<', '<=', '>', '>='], ['+', '-'], ['*', '/', '%']];
  function binary(level = 0) {
    if (level === LEVELS.length) return unary();
    let l = binary(level + 1);
    for (;;) {
      const op = LEVELS[level].find((o) => is(o));
      if (!op) return l;
      const line = toks[i++].line;
      l = { k: 'bin', op, l, r: binary(level + 1), line };
    }
  }
  function ternary() {
    const cond = binary();
    const at = i;
    blank();
    if (!eat('?')) {
      i = at;
      return cond;
    }
    const yes = ternary();
    blank();
    need(':', 'in the condition (a ? b : c)');
    return { k: 'cond', cond, yes, no: ternary(), line: cond.line };
  }

  /** A type after a param's or output's name, kept as text and as its literals. */
  function type() {
    const from = i;
    const literals = [];
    let base = null;
    for (;;) {
      const tok = peek();
      if (tok.t === 'str') {
        literals.push(tok.v.join(''));
        i++;
      } else if (tok.t === 'num') {
        literals.push(tok.v);
        i++;
      } else if (tok.t === 'id') {
        base = tok.v;
        i++;
      } else if (is('{')) {
        object();
        base = 'object';
      } else if (is('(')) {
        i++;
        const inner = type();
        need(')');
        base = inner.base;
        literals.push(...inner.literals);
      } else bad(`Expected a type (string, int, bool, array, object), found ${shown(tok)}.`);
      while (is('[')) {
        i++;
        need(']');
        base = 'array';
      }
      const nullable = Boolean(eat('?'));
      const at = i;
      blank();
      if (eat('|')) {
        blank();
        continue;
      }
      i = at;
      return { base: base ?? (typeof literals[0] === 'number' ? 'int' : 'string'), literals: base === 'array' ? [] : literals, nullable, text: toks.slice(from, i).map((x) => x.v).join('') };
    }
  }

  function declaration(decorators) {
    const tok = peek();
    if (tok.t !== 'id') bad(`Expected a declaration (param, var, resource, module, output), found ${shown(tok)}.`);
    i++;
    const base = { decorators, line: tok.line };
    switch (tok.v) {
      case 'targetScope':
        need('=');
        return { k: 'scope', value: ternary(), ...base };
      case 'param': {
        const id = name('a name for the parameter');
        const t = type();
        return { k: 'param', name: id, type: t, value: eat('=') ? ternary() : null, ...base };
      }
      case 'var': {
        const id = name('a name for the variable');
        if (!is('=')) type();
        need('=');
        return { k: 'var', name: id, value: ternary(), ...base };
      }
      case 'output': {
        const id = name('a name for the output');
        const t = type();
        need('=');
        return { k: 'output', name: id, type: t, value: ternary(), ...base };
      }
      case 'resource':
      case 'module': {
        const id = name(`a symbolic name for the ${tok.v}`);
        if (peek().t !== 'str') bad(`Expected the ${tok.v === 'resource' ? "resource type, such as 'Microsoft.Storage/storageAccounts@2025-01-01'" : 'path of the module'}, found ${shown(peek())}.`);
        const target = toks[i++].v.join('');
        const existing = tok.v === 'resource' && isId('existing') ? Boolean(++i) : false;
        need('=');
        const nested = [];
        const value = body(nested);
        return { k: tok.v, name: id, target, existing, value, nested, ...base };
      }
      case 'type':
      case 'func':
      case 'import':
      case 'using':
      case 'metadata':
      case 'extension':
        throw new BicepError(`"${tok.v}" is real Bicep, but this lab's small compiler doesn't read it.`, tok.line);
      default:
        throw new BicepError(`"${tok.v}" does not start a declaration. A file is made of param, var, resource, module and output.`, tok.line);
    }
  }
  /** A resource's value; nested `resource` declarations inside its braces are taken out first. */
  function body(nested) {
    let depth = 0;
    let started = false;
    for (let j = i; j < toks.length; j++) {
      const tok = toks[j];
      if (tok.t === 'op' && '{[('.includes(tok.v)) {
        depth++;
        started ||= tok.v === '{';
      } else if (tok.t === 'op' && '}])'.includes(tok.v)) depth--;
      if (started && depth === 0) break;
      const first = toks[j - 1]?.t === 'nl';
      if (depth === 1 && first && ((tok.t === 'id' && tok.v === 'resource' && toks[j + 1]?.t === 'id') || (tok.t === 'op' && tok.v === '@'))) {
        const back = i;
        i = j;
        nested.push(statement());
        toks.splice(j, i - j);
        i = back;
        j--;
      }
    }
    return value();
  }
  function statement() {
    const decorators = [];
    while (eat('@')) {
      const e = postfix();
      const call = e.k === 'method' ? { fn: e.fn, args: e.args } : e;
      if (e.k !== 'call' && e.k !== 'method') throw new BicepError('A decorator is written like a call, such as @description(\'…\').', e.line);
      decorators.push({ name: call.fn, args: call.args, line: e.line });
      blank();
    }
    return declaration(decorators);
  }
  return {
    only() {
      const e = ternary();
      if (peek().t !== 'nl') bad(`${shown(peek())} is not expected inside "\${…}".`);
      return e;
    },
    file() {
      const out = [];
      for (blank(); peek().t !== 'end'; blank()) {
        out.push(statement());
        if (!is('\n') && peek().t !== 'end') bad(`${shown(peek())} is not expected here.`);
      }
      return out;
    },
  };
}

// ---- The tree to values --------------------------------------------------------

/** Something only Azure knows while it deploys (a principal id, a key): it prints as ⟦path⟧. */
export class Runtime {
  constructor(path, symbol, secret = false) {
    Object.assign(this, { path, symbol, secret });
  }
  toString() {
    return `⟦${this.path}⟧`;
  }
  toJSON() {
    return String(this);
  }
}

const digest = (...parts) => createHash('sha256').update(parts.map(String).join('|')).digest();
const guidOf = (...parts) => {
  const h = digest('guid', ...parts).toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const str = (v) => (typeof v === 'string' ? v : v === null ? '' : v instanceof Runtime ? String(v) : typeof v === 'object' ? JSON.stringify(v) : String(v));
/** The resource group of the deployment being worked out (compileBicep sets it). */
let group = '';
let groupName = GROUP;
const SUFFIX = 'core.windows.net';

/** `providers/Type/name/subtype/name` from a type and its full name. */
function providerPath(type, name) {
  const [namespace, ...types] = type.split('/');
  const names = name.split('/');
  if (types.length !== names.length)
    throw new BicepError(`The type ${type} has ${types.length} part${types.length === 1 ? '' : 's'} after ${namespace}, so its full name needs ${types.length} too; "${name}" has ${names.length}. For a child resource, use "parent".`);
  return `providers/${namespace}/${types.map((t, k) => `${t}/${names[k]}`).join('/')}`;
}
const typeName = (v) => (v === null ? 'null' : v instanceof Runtime ? 'any' : Array.isArray(v) ? 'array' : { number: 'int', boolean: 'bool' }[typeof v] ?? typeof v);

const FUNCTIONS = {
  toLower: (s) => str(s).toLowerCase(),
  toUpper: (s) => str(s).toUpperCase(),
  uniqueString: (...a) => [...digest('unique', ...a)].slice(0, 13).map((b) => 'abcdefghijklmnopqrstuvwxyz234567'[b % 32]).join(''),
  guid: guidOf,
  concat: (...a) => (Array.isArray(a[0]) ? a.flat() : a.map(str).join('')),
  format: (f, ...a) => f.replace(/\{(\d+)(?::[^}]*)?\}/g, (_, n) => str(a[n])),
  replace: (s, a, b) => str(s).replaceAll(a, b),
  substring: (s, from, n) => str(s).slice(from, n === undefined ? undefined : from + n),
  take: (v, n) => v.slice(0, n),
  skip: (v, n) => v.slice(n),
  length: (v) => (typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).length : v.length),
  contains: (v, x) => (Array.isArray(v) || typeof v === 'string' ? v.includes(x) : x in v),
  empty: (v) => v === null || (typeof v === 'object' ? !Object.keys(v).length : v === ''),
  string: str,
  int: (v) => Number.parseInt(v, 10),
  bool: (v) => str(v).toLowerCase() === 'true',
  split: (s, by) => s.split(by),
  join: (a, by) => a.map(str).join(by),
  startsWith: (a, b) => a.toLowerCase().startsWith(b.toLowerCase()),
  endsWith: (a, b) => a.toLowerCase().endsWith(b.toLowerCase()),
  trim: (s) => s.trim(),
  padLeft: (v, n, c = ' ') => str(v).padStart(n, c),
  first: (v) => v[0],
  last: (v) => v.at(-1),
  union: (...a) => (Array.isArray(a[0]) ? [...new Set(a.flat())] : Object.assign({}, ...a)),
  range: (from, n) => Array.from({ length: n }, (_, k) => from + k),
  items: (o) => Object.keys(o).sort().map((key) => ({ key, value: o[key] })),
  min: (...a) => Math.min(...a.flat()),
  max: (...a) => Math.max(...a.flat()),
  json: (s) => JSON.parse(s),
  base64: (s) => Buffer.from(s).toString('base64'),
  uriComponent: encodeURIComponent,
  any: (v) => v,
  coalesce: (...a) => a.find((v) => v !== null) ?? null,
  map: (list, fn) => list.map((v, k) => fn(v, k)),
  filter: (list, fn) => list.filter((v, k) => fn(v, k)),
  reduce: (list, start, fn) => list.reduce((a, b) => fn(a, b), start),
  sort: (list, fn) => list.toSorted((a, b) => (fn(a, b) ? -1 : 1)),
  flatten: (list) => list.flat(),
  toObject: (list, key, value = (v) => v) => Object.fromEntries(list.map((v) => [key(v), value(v)])),
  resourceId: (...a) => {
    const at = a.findIndex((x) => /^[\w.]+\/[\w./]+$/.test(x));
    const [sub, rg] = at === 2 ? a : at === 1 ? [SUBSCRIPTION, a[0]] : [SUBSCRIPTION, groupName];
    return `/subscriptions/${sub}/resourceGroups/${rg}/${providerPath(a[at], a.slice(at + 1).join('/'))}`;
  },
  subscriptionResourceId: (...a) => {
    const at = a.findIndex((x) => /^[\w.]+\/[\w./]+$/.test(x));
    return `/subscriptions/${at ? a[0] : SUBSCRIPTION}/${providerPath(a[at], a.slice(at + 1).join('/'))}`;
  },
  tenantResourceId: (type, ...n) => `/${providerPath(type, n.join('/'))}`,
  extensionResourceId: (base, type, ...n) => `${base}/${providerPath(type, n.join('/'))}`,
  resourceGroup: () => ({ name: groupName, id: group, location: 'centralindia', tags: {} }),
  subscription: () => ({ subscriptionId: SUBSCRIPTION, id: `/subscriptions/${SUBSCRIPTION}`, tenantId: TENANT, displayName: 'Learning' }),
  tenant: () => ({ tenantId: TENANT }),
  deployment: () => ({ name: 'main' }),
  environment: () => ({
    name: 'AzureCloud',
    suffixes: { storage: SUFFIX, keyvaultDns: '.vault.azure.net', sqlServerHostname: '.database.windows.net', acrLoginServer: '.azurecr.io' },
    authentication: { loginEndpoint: 'https://login.microsoftonline.com/' },
    resourceManager: 'https://management.azure.com/',
  }),
};
const ONLY_IN_DEFAULTS = { newGuid: () => guidOf('new', Math.random()), utcNow: () => new Date().toISOString() };

/** What a resource's properties say before it exists: the few an app's settings need, else a Runtime. */
function runtimeProperty(r, path) {
  const [first, ...rest] = path;
  if (/^list(Keys|AccountSas|ServiceSas)?$/i.test(first)) return new Runtime(`${r.symbol}.${path.join('.')}`, r.symbol, true);
  if (r.type === 'Microsoft.Storage/storageAccounts' && first === 'properties' && rest[0] === 'primaryEndpoints' && rest.length === 2)
    return later(`https://${r.fullName}.${rest[1]}.${SUFFIX}/`);
  if (r.type === 'Microsoft.KeyVault/vaults' && path.join('.') === 'properties.vaultUri') return later(`https://${r.fullName}.vault.azure.net/`);
  return new Runtime(`${r.symbol}.${path.join('.')}`, r.symbol);
}

/** Addresses that are worked out here, although Azure only knows them during the deployment. */
const runtimeTexts = new Set();
const later = (text) => {
  runtimeTexts.add(text);
  return text;
};
/** Does a value need something that exists only during the deployment? */
function isRuntime(v) {
  if (v instanceof Runtime) return true;
  if (typeof v === 'string') return v.includes('⟦') || [...runtimeTexts].some((x) => v.includes(x));
  return Boolean(v) && typeof v === 'object' && !(v instanceof ResourceRef) && Object.values(v).some(isRuntime);
}

/** Stands for a resource in expressions until a property is asked for. */
class ResourceRef {
  constructor(resource, path = []) {
    this.resource = resource;
    this.path = path;
  }
}

const settle = (v) => (v instanceof ResourceRef ? (v.path.length ? runtimeProperty(v.resource, v.path) : v) : v);

export function compileBicep(source, { params: given = {}, group: intoGroup = GROUP } = {}) {
  groupName = intoGroup;
  runtimeTexts.clear();
  group = `/subscriptions/${SUBSCRIPTION}/resourceGroups/${intoGroup}`;
  const errors = [];
  const result = { ok: false, errors, targetScope: 'resourceGroup', params: [], resources: [], modules: [], outputs: {} };
  const fail = (e) => {
    if (!(e instanceof BicepError)) throw e;
    errors.push({ line: e.line, message: e.message });
    return result;
  };
  let statements;
  try {
    statements = parse(tokenize(String(source ?? '').replace(/\r\n?/g, '\n'))).file();
  } catch (e) {
    return fail(e);
  }

  const symbols = new Map();
  const cache = new Map();
  const busy = new Set();
  let owner = null;

  const define = (s) => {
    if (symbols.has(s.name)) throw new BicepError(`The name "${s.name}" is used twice (also on line ${symbols.get(s.name).line}).`, s.line);
    symbols.set(s.name, s);
  };
  const guess = (word, words) => {
    const near = words.find((w) => w.toLowerCase() === word.toLowerCase()) ?? words.find((w) => w.startsWith(word.slice(0, 4)) && Math.abs(w.length - word.length) < 3);
    return near ? ` Did you mean "${near}"?` : '';
  };

  function ev(e, scope = {}) {
    const go = (x) => settle(ev(x, scope));
    const fn = (x) => {
      if (x.k !== 'fn') return go(x);
      return (...values) => go2(x.body, { ...scope, ...Object.fromEntries(x.params.map((p, k) => [p, values[k]])) });
    };
    const go2 = (x, s) => settle(ev(x, s));
    switch (e.k) {
      case 'lit':
        return e.v;
      case 'str':
        return e.parts.map((p) => (typeof p === 'string' ? p : str(whole(go(p), e.line)))).join('');
      case 'ref': {
        if (e.name in scope) return scope[e.name];
        const s = symbols.get(e.name);
        if (!s) throw new BicepError(`The name "${e.name}" does not exist in this file.${guess(e.name, [...symbols.keys(), ...Object.keys(scope)])}`, e.line);
        return lookup(s, e.line);
      }
      case 'obj': {
        const out = {};
        for (const p of e.props) {
          if (p.spread) Object.assign(out, go(p.spread));
          else {
            const key = go(p.key);
            if (Object.hasOwn(out, key)) throw new BicepError(`The property "${key}" is written twice in the same object.`, p.line);
            out[key] = whole(go(p.value), p.line);
          }
        }
        return out;
      }
      case 'arr':
        return e.items.flatMap((x) => (x.spread ? go(x.spread) : [whole(go(x), e.line)]));
      case 'for': {
        const list = early(go(e.list), 'The list of a loop', e.line);
        if (!Array.isArray(list)) throw new BicepError(`A loop goes over an array, not ${typeName(list)}.`, e.line);
        return list.map((v, k) => go2(e.body, { ...scope, [e.item]: v, ...(e.index ? { [e.index]: k } : {}) }));
      }
      case 'cond':
        return go(e.cond) ? go(e.yes) : go(e.no);
      case 'not':
        return !go(e.e);
      case 'neg':
        return -go(e.e);
      case 'bin':
        return operator(e, go);
      case 'prop': {
        const of = ev(e.of, scope);
        if (of instanceof ResourceRef) return property(of, e);
        if (of instanceof Runtime) return new Runtime(`${of.path}.${e.prop}`, of.symbol, of.secret);
        if (Array.isArray(of) || of === null || typeof of !== 'object') {
          if (e.safe) return null;
          throw new BicepError(`${of === null ? 'null' : `This ${typeName(of)}`} has no property "${e.prop}".`, e.line);
        }
        if (!(e.prop in of)) {
          if (e.safe) return null;
          throw new BicepError(`There is no property "${e.prop}" here.${guess(e.prop, Object.keys(of))}`, e.line);
        }
        return of[e.prop];
      }
      case 'at': {
        const of = ev(e.of, scope);
        const at = go(e.at);
        if (of instanceof ResourceRef) return property(of, { prop: at, line: e.line });
        if (of instanceof Runtime) return new Runtime(`${of.path}[${at}]`, of.symbol, of.secret);
        const v = of?.[at];
        if (v === undefined) throw new BicepError(`There is no item ${JSON.stringify(at)} here.`, e.line);
        return v;
      }
      case 'nested': {
        const of = ev(e.of, scope);
        const child = of instanceof ResourceRef && of.resource.nested?.get(e.name);
        if (!child) throw new BicepError(`There is no nested resource "${e.name}" here.`, e.line);
        return new ResourceRef(build(child, null, e.line));
      }
      case 'method': {
        const of = ev(e.of, scope);
        if (e.of.k === 'ref' && (e.of.name === 'az' || e.of.name === 'sys')) return go({ ...e, k: 'call' });
        if (of instanceof ResourceRef) {
          note(of.resource);
          return new Runtime(`${of.resource.symbol}.${e.fn}()`, of.resource.symbol, /^list|getSecret/i.test(e.fn));
        }
        throw new BicepError(`"${e.fn}" is not a function of this value.`, e.line);
      }
      case 'call': {
        if (e.fn in ONLY_IN_DEFAULTS && !scope.$default) throw new BicepError(`${e.fn}() may only be used in the default value of a param.`, e.line);
        if (/^list(Keys)?$/i.test(e.fn)) {
          e.args.forEach(go);
          return new Runtime(`${e.fn}()`, null, true);
        }
        if (e.fn === 'reference') return new Runtime('reference()', null);
        const f = FUNCTIONS[e.fn] ?? ONLY_IN_DEFAULTS[e.fn];
        if (!f) throw new BicepError(`There is no function "${e.fn}" in this lab's Bicep.${guess(e.fn, Object.keys(FUNCTIONS))}`, e.line);
        try {
          const args = e.args.map((a) => whole(fn(a), e.line));
          const out = f(...args);
          // A hash of something unknown is unknown too.
          return ['guid', 'uniqueString', 'base64'].includes(e.fn) && args.some(isRuntime) ? later(out) : out;
        } catch (err) {
          throw err instanceof BicepError && err.line ? err : new BicepError(err instanceof BicepError ? err.message : `${e.fn}() can't work with these values: ${err.message}`, e.line);
        }
      }
      case 'fn':
        return fn(e);
      case 'if':
        throw new BicepError('"if" belongs right after the "=" of a resource. For a value, use condition ? a : b.', e.line);
      default:
        throw new BicepError('This expression is not one the lab can read.', e.line);
    }
  }
  /** A resource by its symbol is fine for scope, parent and dependsOn, not inside a value. */
  function whole(v, line) {
    if (v instanceof ResourceRef) throw new BicepError(`"${v.resource.symbol}" is a whole resource. Say which property you mean, such as ${v.resource.symbol}.id or ${v.resource.symbol}.name.`, line);
    return v;
  }
  function operator(e, go) {
    const l = go(e.l);
    if (e.op === '??') return l === null || l === undefined ? go(e.r) : l;
    if (e.op === '&&') return Boolean(l) && Boolean(go(e.r));
    if (e.op === '||') return Boolean(l) || Boolean(go(e.r));
    const r = go(e.r);
    const same = JSON.stringify(l) === JSON.stringify(r);
    if (e.op === '==') return same;
    if (e.op === '!=') return !same;
    if (e.op === '=~') return str(l).toLowerCase() === str(r).toLowerCase();
    if (e.op === '!~') return str(l).toLowerCase() !== str(r).toLowerCase();
    if (e.op === '+' && (typeof l === 'string' || typeof r === 'string')) throw new BicepError("Bicep joins text with '${a}${b}', not with +.", e.line);
    const [a, b] = [l, r];
    return { '<': a < b, '<=': a <= b, '>': a > b, '>=': a >= b, '+': a + b, '-': a - b, '*': a * b, '/': Math.trunc(a / b), '%': a % b }[e.op];
  }

  /** The resource whose body is being worked out depends on every resource it names. */
  function note(r) {
    if (owner && owner !== r) owner.refs.add(r.symbol);
  }
  function property(ref, e) {
    const r = ref.resource;
    note(r);
    if (ref.path.length) {
      // What the file itself says about the resource is known (sku, properties the author wrote).
      const own = [...ref.path, e.prop].reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), r.body);
      if (own !== undefined && typeof own !== 'object') return own;
      return new ResourceRef(r, [...ref.path, e.prop]);
    }
    if (r.module) return e.prop === 'name' ? r.fullName : new ResourceRef(r, [e.prop]);
    if (e.prop === 'id') return r.id;
    if (e.prop === 'name') return r.name;
    if (e.prop === 'type') return r.type;
    if (e.prop === 'apiVersion') return r.apiVersion;
    if (['location', 'tags', 'kind'].includes(e.prop) && r.body?.[e.prop] !== undefined) return r.body[e.prop];
    if (!['properties', 'identity', 'sku', 'location', 'tags', 'kind', 'zones', 'plan', 'eTag', 'systemData'].includes(e.prop))
      throw new BicepError(`A resource has no property "${e.prop}" at its top level. Most are under .properties.`, e.line);
    return new ResourceRef(r, [e.prop]);
  }

  function lookup(s, line) {
    if (cache.has(s)) return cache.get(s);
    if (s.k === 'output') throw new BicepError(`"${s.name}" is an output: it can't be used inside the file.`, line);
    if (busy.has(s)) throw new BicepError(`"${s.name}" depends on itself, directly or through others.`, line);
    busy.add(s);
    try {
      let v;
      if (s.k === 'param') v = parameter(s);
      else if (s.k === 'var') v = settle(ev(s.value));
      else v = resources(s);
      cache.set(s, v);
      return v;
    } finally {
      busy.delete(s);
    }
  }
  function parameter(s) {
    let v;
    if (s.name in given) v = given[s.name];
    else if (s.value) v = settle(ev(s.value, { $default: true }));
    else if (s.type.nullable) v = null;
    else throw new BicepError(`The parameter "${s.name}" has no default value and the deployment was given none.`, s.line);
    const { base, literals, nullable } = s.type;
    const allowed = s.decorators.find((d) => d.name === 'allowed');
    const values = allowed ? settle(ev(allowed.args[0])) : literals;
    if (v !== null || !nullable) {
      if (!['string', 'int', 'bool', 'object', 'array'].includes(base)) throw new BicepError(`"${base}" is not a type here. Use string, int, bool, object or array.${base === 'number' ? ' Numbers are int.' : base === 'boolean' ? ' Booleans are bool.' : ''}`, s.line);
      if (!(v instanceof Runtime) && typeName(v) !== base) throw new BicepError(`The parameter "${s.name}" is ${base}, but its value is ${typeName(v)}.`, s.line);
      if (values.length && !values.includes(v)) throw new BicepError(`The parameter "${s.name}" may be ${values.map((x) => `'${x}'`).join(', ')}; its value is '${v}'.`, s.line);
      const rule = (n) => s.decorators.find((d) => d.name === n) && settle(ev(s.decorators.find((d) => d.name === n).args[0]));
      const size = typeof v === 'number' ? v : v?.length;
      const [lo, hi] = typeof v === 'number' ? [rule('minValue'), rule('maxValue')] : [rule('minLength'), rule('maxLength')];
      if (lo !== undefined && size < lo) throw new BicepError(`The parameter "${s.name}" is smaller than its minimum, ${lo}.`, s.line);
      if (hi !== undefined && size > hi) throw new BicepError(`The parameter "${s.name}" is larger than its maximum, ${hi}.`, s.line);
    }
    return v;
  }

  /** A resource or module declaration as one ResourceRef, or an array of them for a loop. */
  const early = (v, what, line) => {
    if (isRuntime(v)) throw new BicepError(`${what} must be known before the deployment starts. This one needs a value that exists only when a resource is there. (The id and the name of a resource are known.)`, line);
    return v;
  };
  function resources(s, parent = null) {
    if (s.value.k !== 'for') {
      const r = build(s, parent, s.line);
      return new ResourceRef(r);
    }
    const loop = s.value;
    const list = early(settle(ev(loop.list)), 'The list of a loop', loop.line);
    if (!Array.isArray(list)) throw new BicepError(`A loop goes over an array, not ${typeName(list)}.`, loop.line);
    return list.map((v, k) => new ResourceRef(build(s, parent, s.line, loop.body, { [loop.item]: v, ...(loop.index ? { [loop.index]: k } : {}) }, k)));
  }
  const built = new Map();
  function build(s, parent, line, value = s.value, scope = {}, index = null) {
    const key = index === null ? s : `${s.name}[${index}]`;
    if (built.has(key)) return built.get(key);
    const symbol = index === null ? s.name : `${s.name}[${index}]`;
    const before = owner;
    const r = { symbol, declared: s.name, line: s.line, existing: Boolean(s.existing), condition: true, refs: new Set(), nested: new Map(), module: s.k === 'module' };
    owner = r;
    try {
      let body = value;
      if (body.k === 'if') {
        r.condition = Boolean(early(settle(ev(body.cond, scope)), 'A condition', body.line));
        body = body.body;
      }
      if (body.k !== 'obj') throw new BicepError(`"${s.name}" needs a body in braces: { … }`, s.line);
      const prop = (n) => body.props.find((p) => !p.spread && p.key.parts.length === 1 && p.key.parts[0] === n);
      const from = (n) => (prop(n) ? ev(prop(n).value, scope) : undefined);
      if (r.module) {
        r.path = s.target;
        r.fullName = r.name = from('name') === undefined ? s.name : str(settle(from('name')));
        const scoped = prop('scope');
        if (scoped) ev(scoped.value, scope);
        r.params = prop('params') ? settle(ev(prop('params').value, scope)) : {};
        built.set(key, r);
        result.modules.push(r);
        return r;
      }
      // A nested resource may leave the version out: it takes its parent's.
      const written = parent && !s.target.includes('@') ? `${s.target}@${parent.apiVersion}` : s.target;
      const m = /^([^@]+)@(\d{4}-\d\d-\d\d(?:-(?:preview|alpha|beta|privatepreview))?)$/.exec(written);
      if (!m) throw new BicepError(`'${s.target}' is not a resource type with a version. Write 'Microsoft.Provider/type@YYYY-MM-DD'.`, s.line);
      let type = m[1];
      r.apiVersion = m[2];
      if (!prop('name')) throw new BicepError(`The resource "${s.name}" has no "name".`, s.line);
      const above = prop('parent') ? from('parent') : parent ? new ResourceRef(parent) : null;
      if (prop('parent') && !(above instanceof ResourceRef && !above.path.length)) throw new BicepError(`"parent" is the symbolic name of a resource in this file, without quotes.`, prop('parent').line);
      if (parent && !type.includes('.')) type = `${parent.type}/${type}`;
      if (!/^[\w.]+\/[\w/]+$/.test(type)) throw new BicepError(`'${s.target}' is not a full resource type. It starts with a provider, such as Microsoft.Storage/…`, s.line);
      r.type = type;
      r.name = str(whole(settle(from('name')), prop('name').line));
      if (!r.existing) early(r.name, 'The name of a resource', prop('name').line);
      if (above) {
        note(above.resource);
        r.parent = above.resource;
        if (type.split('/').slice(0, -1).join('/').toLowerCase() !== above.resource.type.toLowerCase())
          throw new BicepError(`A ${type} can't have a ${above.resource.type} as its parent. It needs a ${type.split('/').slice(0, -1).join('/')}.`, s.line);
      }
      r.fullName = above ? `${above.resource.fullName}/${r.name}` : r.name;
      let home = type === 'Microsoft.Resources/resourceGroups' || result.targetScope === 'subscription' ? `/subscriptions/${SUBSCRIPTION}` : group;
      const scoped = prop('scope');
      if (scoped) {
        const target = from('scope');
        if (target instanceof ResourceRef && !target.path.length) {
          note(target.resource);
          home = target.resource.id;
          r.scope = target.resource.id;
        } else if (target && typeof target === 'object' && typeof target.id === 'string') r.scope = home = target.id;
        else throw new BicepError('"scope" is a resource by its symbolic name (no quotes, no .id), or resourceGroup() or subscription().', scoped.line);
      } else r.scope = above ? above.resource.scope : home;
      try {
        r.id = type === 'Microsoft.Resources/resourceGroups' ? `${home}/resourceGroups/${r.name}` : `${home}/${providerPath(type, r.fullName)}`;
      } catch (e) {
        throw new BicepError(e.message, prop('name').line);
      }
      built.set(key, r);
      r.body = {};
      for (const p of body.props) {
        if (p.spread) {
          Object.assign(r.body, settle(ev(p.spread, scope)));
          continue;
        }
        const n = settle(ev(p.key, scope));
        if (n === 'parent' || n === 'scope') continue;
        if (n === 'dependsOn') {
          const list = p.value.k === 'arr' ? p.value.items.map((x) => ev(x, scope)).flat() : [];
          for (const d of list) {
            if (!(d instanceof ResourceRef)) throw new BicepError('dependsOn lists resources by their symbolic names.', p.line);
            note(d.resource);
          }
          continue;
        }
        if (Object.hasOwn(r.body, n)) throw new BicepError(`The property "${n}" is written twice in the same resource.`, p.line);
        r.body[n] = whole(settle(ev(p.value, scope)), p.line);
      }
      for (const n of s.nested ?? []) r.nested.set(n.name, n);
      result.resources.push(r);
      for (const n of s.nested ?? []) resources(n, r);
      return r;
    } catch (e) {
      if (e instanceof BicepError && e.line === undefined) e.line = line;
      throw e;
    } finally {
      owner = before;
    }
  }

  try {
    for (const s of statements) {
      if (s.k === 'scope') result.targetScope = settle(ev(s.value));
      else if (s.k !== 'output') define(s);
    }
    for (const s of statements) {
      if (s.k === 'param') {
        const has = (n) => s.decorators.some((d) => d.name === n);
        result.params.push({
          name: s.name,
          type: s.type.base,
          line: s.line,
          hasDefault: Boolean(s.value),
          secure: has('secure'),
          allowed: s.type.literals.length ? s.type.literals : has('allowed') ? settle(ev(s.decorators.find((d) => d.name === 'allowed').args[0])) : null,
          value: lookup(s, s.line),
        });
      } else if (s.k === 'output') {
        if (s.name in result.outputs) throw new BicepError(`The output "${s.name}" is written twice.`, s.line);
        const value = whole(settle(ev(s.value)), s.line);
        if (!(value instanceof Runtime) && value !== null && typeName(value) !== s.type.base) throw new BicepError(`The output "${s.name}" is ${s.type.base}, but its value is ${typeName(value)}.`, s.line);
        result.outputs[s.name] = value;
      } else if (s.k !== 'scope') lookup(s, s.line);
    }
    result.ok = true;
    return result;
  } catch (e) {
    return fail(e);
  }
}

/** Every value in a tree that came from Azure at deploy time (Runtime), also inside texts. */
export function secretsIn(value) {
  const found = [];
  const walk = (v) => {
    if (v instanceof Runtime) {
      if (v.secret) found.push(String(v));
    } else if (typeof v === 'string') {
      if (/⟦[^⟧]*list[^⟧]*⟧/i.test(v)) found.push(v);
    } else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(value);
  return found;
}

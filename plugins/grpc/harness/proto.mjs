// Reads the learner's .proto files. protobufjs does the real work (it is what
// @grpc/proto-loader uses), but it forgives things that Google's compiler,
// protoc, refuses, and it often doesn't say where a mistake is. So a small
// reader of our own goes first: it knows the rules of proto3 a learner meets,
// and answers in protoc's manner, with the line in the editor.
//
// Not covered: proto2 and editions, extensions, groups, custom options (they
// are skipped), and imports of anything but the files of the step and
// google/protobuf/*.
import protobuf from 'protobufjs';

const SCALARS = new Set(
  'double float int32 int64 uint32 uint64 sint32 sint64 fixed32 fixed64 sfixed32 sfixed64 bool string bytes'.split(' '),
);
const MAP_KEYS = new Set([...SCALARS].filter((s) => !['double', 'float', 'bytes'].includes(s)));
const GOOGLE = {
  'google/protobuf/timestamp.proto': ['google.protobuf.Timestamp'],
  'google/protobuf/duration.proto': ['google.protobuf.Duration'],
  'google/protobuf/empty.proto': ['google.protobuf.Empty'],
  'google/protobuf/field_mask.proto': ['google.protobuf.FieldMask'],
  'google/protobuf/any.proto': ['google.protobuf.Any'],
  'google/protobuf/struct.proto': ['google.protobuf.Struct', 'google.protobuf.Value', 'google.protobuf.ListValue', 'google.protobuf.NullValue'],
  'google/protobuf/wrappers.proto': ['DoubleValue', 'FloatValue', 'Int64Value', 'UInt64Value', 'Int32Value', 'UInt32Value', 'BoolValue', 'StringValue', 'BytesValue'].map((n) => `google.protobuf.${n}`),
};
const MAX_NUMBER = 536_870_911;

export class ProtoError extends Error {
  constructor(message, line, file) {
    super(message);
    this.name = 'ProtoError';
    this.line = line;
    this.file = file;
  }
}

/** `[{ t: text, line, str: true for a string }]`, without comments. */
function tokens(text, file) {
  const out = [];
  let line = 1;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '\n') line++, i++;
    else if (/\s/.test(c)) i++;
    else if (text.startsWith('//', i)) while (i < text.length && text[i] !== '\n') i++;
    else if (text.startsWith('/*', i)) {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) throw new ProtoError('End-of-file inside block comment.', line, file);
      for (; i < end + 2; i++) if (text[i] === '\n') line++;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      if (text[j] !== c) throw new ProtoError('This string has no closing quote.', line, file);
      out.push({ t: text.slice(i + 1, j), line, str: true });
      i = j + 1;
    } else {
      const m = /^(?:\.?[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*|0[xX][\da-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|.)/.exec(text.slice(i, i + 300));
      out.push({ t: m[0], line });
      i += m[0].length;
    }
  }
  return out;
}

const isName = (tok) => tok && !tok.str && /^[A-Za-z_]\w*$/.test(tok.t);
const isType = (tok) => tok && !tok.str && /^\.?[A-Za-z_][\w.]*$/.test(tok.t);

/** One file as a small tree; throws a ProtoError at the first mistake in its grammar. */
function read(text, file) {
  const list = tokens(text, file);
  let at = 0;
  const peek = () => list[at];
  const last = () => list[Math.max(0, at - 1)];
  const fail = (message, tok) => {
    throw new ProtoError(message, (tok ?? last() ?? { line: 1 }).line, file);
  };
  const expect = (t, what) => {
    const tok = peek();
    if (!tok || tok.str || tok.t !== t) {
      // A forgotten semicolon belongs to the line before, where the learner has to write it.
      const near = t === ';' && last() ? last() : (tok ?? last());
      fail(`Expected "${t}"${what ? ` ${what}` : ''}.`, near);
    }
    at++;
    return tok;
  };
  const eat = (t) => (peek() && !peek().str && peek().t === t ? list[at++] : null);
  const name = (what) => (isName(peek()) ? list[at++] : fail(`Expected ${what}.`, peek()));
  const type = () => (isType(peek()) ? list[at++] : fail('Expected a type name.', peek()));
  const int = (what) => {
    const minus = eat('-');
    const tok = peek();
    if (!tok || !/^(?:0[xX][\da-fA-F]+|\d+)$/.test(tok.t)) fail(`Expected ${what}.`, tok);
    at++;
    return (minus ? -1 : 1) * Number(tok.t);
  };
  /** Skips to the end of an option: `= …;` or `[ … ]`. */
  const skipTo = (end) => {
    let depth = 0;
    while (peek()) {
      const { t, str } = list[at++];
      if (str) continue;
      if (depth === 0 && t === end) return;
      if ('{[('.includes(t)) depth++;
      else if ('}])'.includes(t)) depth--;
    }
    fail(`Expected "${end}".`);
  };
  const reserved = (into, what) => {
    const line = last().line;
    for (;;) {
      if (peek()?.str) into.reservedNames.push({ name: list[at++].t, line });
      else if (isName(peek())) fail(`Reserved names must be string literals: write reserved "${peek().t}".`, peek());
      else {
        const from = int(what);
        let to = from;
        if (eat('to')) to = eat('max') ? MAX_NUMBER : int(what);
        into.reserved.push({ from, to, line });
      }
      if (!eat(',')) break;
    }
    expect(';');
  };
  const field = (into, oneof) => {
    const start = peek();
    let label = null;
    if (['optional', 'repeated', 'required'].includes(start?.t) && isType(list[at + 1])) {
      label = list[at++].t;
      if (label === 'required') fail('Required fields are not allowed in proto3.', start);
      if (oneof) fail('Fields in oneofs must not have labels (required / optional / repeated).', start);
    }
    let typeTok = type();
    let map = null;
    if (typeTok.t === 'map' && eat('<')) {
      const key = type();
      expect(',');
      const value = type();
      expect('>');
      if (label) fail(`Field labels (required/optional/repeated) are not allowed on map fields.`, start);
      if (oneof) fail('Map fields are not allowed in oneofs.', start);
      if (!MAP_KEYS.has(key.t)) fail('Key in map fields cannot be float/double, bytes or message types.', key);
      map = key.t;
      typeTok = value;
    }
    const nameTok = name('field name');
    if (!eat('=')) fail('Missing field number.', nameTok);
    const number = int('field number');
    const from = at;
    if (eat('[')) skipTo(']');
    const options = list.slice(from, at).map((tok) => tok.t).join('');
    expect(';');
    into.fields.push({ name: nameTok.t, number, type: typeTok.t, label, map, oneof: oneof ?? null, deprecated: /\bdeprecated=true\b/.test(options), line: nameTok.line, typeLine: typeTok.line });
  };
  const readEnum = () => {
    const nameTok = name('enum name');
    const e = { kind: 'enum', name: nameTok.t, line: nameTok.line, values: [], reserved: [], reservedNames: [], alias: false };
    expect('{');
    while (!eat('}')) {
      if (!peek()) fail('Reached end of input in enum definition (missing \'}\').', nameTok);
      if (eat(';')) continue;
      if (eat('option')) {
        if (peek()?.t === 'allow_alias' && list[at + 2]?.t === 'true') e.alias = true;
        skipTo(';');
      } else if (peek().t === 'reserved') at++, reserved(e, 'enum number range');
      else {
        const v = name('enum constant name');
        if (!eat('=')) fail('Missing numeric value for enum constant.', v);
        const number = int('integer');
        if (eat('[')) skipTo(']');
        expect(';');
        e.values.push({ name: v.t, number, line: v.line });
      }
    }
    return e;
  };
  const readMessage = () => {
    const nameTok = name('message name');
    const m = { kind: 'message', name: nameTok.t, line: nameTok.line, fields: [], oneofs: [], nested: [], reserved: [], reservedNames: [] };
    expect('{');
    while (!eat('}')) {
      if (!peek()) fail('Reached end of input in message definition (missing \'}\').', nameTok);
      const t = peek().t;
      const follows = list[at + 1];
      if (eat(';')) continue;
      if (t === 'message' && isName(follows) && list[at + 2]?.t === '{') at++, m.nested.push(readMessage());
      else if (t === 'enum' && isName(follows) && list[at + 2]?.t === '{') at++, m.nested.push(readEnum());
      else if (t === 'option') at++, skipTo(';');
      else if (t === 'reserved') at++, reserved(m, 'field name or number range');
      else if (t === 'oneof' && isName(follows) && list[at + 2]?.t === '{') {
        at++;
        const o = name('oneof name');
        m.oneofs.push({ name: o.t, line: o.line });
        expect('{');
        const before = m.fields.length;
        while (!eat('}')) {
          if (!peek()) fail('Reached end of input in oneof definition (missing \'}\').', o);
          if (eat('option')) skipTo(';');
          else field(m, o.t);
        }
        if (m.fields.length === before) fail('Oneof must have at least one field.', o);
      } else field(m, null);
    }
    return m;
  };
  const readService = () => {
    const nameTok = name('service name');
    const s = { kind: 'service', name: nameTok.t, line: nameTok.line, methods: [] };
    expect('{');
    while (!eat('}')) {
      if (!peek()) fail('Reached end of input in service definition (missing \'}\').', nameTok);
      if (eat(';')) continue;
      if (eat('option')) {
        skipTo(';');
        continue;
      }
      expect('rpc');
      const rpc = name('method name');
      const side = () => {
        expect('(');
        const stream = peek()?.t === 'stream' && isType(list[at + 1]) ? !!list[at++] : false;
        const ty = type();
        expect(')');
        return { type: ty.t, stream, line: ty.line };
      };
      const request = side();
      expect('returns');
      const response = side();
      if (eat('{')) skipTo('}');
      else expect(';');
      s.methods.push({ name: rpc.t, line: rpc.line, request, response });
    }
    return s;
  };

  const tree = { file, syntax: null, pkg: '', imports: [], items: [] };
  while (peek()) {
    const tok = list[at++];
    if (tok.t === ';') continue;
    if (tok.t === 'syntax') {
      expect('=');
      tree.syntax = list[at++]?.t;
      if (tree.syntax !== 'proto3') fail(`This lab uses proto3: write syntax = "proto3"; (you have "${tree.syntax}").`, tok);
      expect(';');
    } else if (!tree.syntax) fail('The file needs `syntax = "proto3";` as its first line. Without it, it is read as proto2.', tok);
    else if (tok.t === 'package') {
      tree.pkg = type().t;
      expect(';');
    } else if (tok.t === 'import') {
      if (['public', 'weak'].includes(peek()?.t)) at++;
      if (!peek()?.str) fail('Expected a string naming the file to import.', peek());
      tree.imports.push({ path: list[at].t, line: list[at++].line });
      expect(';');
    } else if (tok.t === 'option') skipTo(';');
    else if (tok.t === 'message') tree.items.push(readMessage());
    else if (tok.t === 'enum') tree.items.push(readEnum());
    else if (tok.t === 'service') tree.items.push(readService());
    else fail('Expected top-level statement (e.g. "message").', tok);
  }
  if (!tree.syntax) throw new ProtoError('The file needs `syntax = "proto3";` as its first line.', 1, file);
  return tree;
}

/** The distance between two words, for "did you mean". */
function near(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = keep;
    }
  }
  return row[b.length];
}

/** The rules protoc applies once the grammar is right. */
function validate(trees) {
  const defined = new Map(); // full name → kind
  const walk = (tree, item, scope) => {
    const full = scope ? `${scope}.${item.name}` : item.name;
    const clash = (name, line, where) => {
      const key = where ? `${where}.${name}` : name;
      if (defined.has(key)) throw new ProtoError(`"${name}" is already defined in "${where}".`, line, tree.file);
      return key;
    };
    defined.set(clash(item.name, item.line, scope), item.kind);
    item.full = full;
    if (item.kind === 'enum') {
      if (!item.values.length) throw new ProtoError('Enums must contain at least one value.', item.line, tree.file);
      if (item.values[0].number !== 0) throw new ProtoError('The first enum value must be zero for open enums.', item.values[0].line, tree.file);
      const numbers = new Map();
      for (const v of item.values) {
        const key = scope ? `${scope}.${v.name}` : v.name;
        if (defined.has(key))
          throw new ProtoError(`"${v.name}" is already defined in "${scope}". Note that enum values use C++ scoping rules, meaning that enum values are siblings of their type, not children of it.`, v.line, tree.file);
        defined.set(key, 'value');
        if (numbers.has(v.number) && !item.alias)
          throw new ProtoError(`"${v.name}" uses the same enum value as "${numbers.get(v.number)}". If this is intended, set 'option allow_alias = true;' to the enum definition.`, v.line, tree.file);
        numbers.set(v.number, v.name);
        if (item.reserved.some((r) => v.number >= r.from && v.number <= r.to)) throw new ProtoError(`Enum value "${v.name}" uses reserved number ${v.number}.`, v.line, tree.file);
        if (item.reservedNames.some((r) => r.name === v.name)) throw new ProtoError(`Enum value "${v.name}" is reserved.`, v.line, tree.file);
      }
    }
    if (item.kind === 'message') {
      const names = new Map();
      const numbers = new Map();
      for (const o of item.oneofs) names.set(o.name, o.line);
      for (const f of item.fields) {
        if (names.has(f.name)) throw new ProtoError(`"${f.name}" is already defined in "${full}".`, f.line, tree.file);
        names.set(f.name, f.line);
        if (!(f.number >= 1)) throw new ProtoError('Field numbers must be positive integers.', f.line, tree.file);
        if (f.number > MAX_NUMBER) throw new ProtoError(`Field numbers cannot be greater than ${MAX_NUMBER}.`, f.line, tree.file);
        if (f.number >= 19000 && f.number <= 19999) throw new ProtoError('Field numbers 19000 through 19999 are reserved for the protocol buffer library implementation.', f.line, tree.file);
        if (numbers.has(f.number)) throw new ProtoError(`Field number ${f.number} has already been used in "${full}" by field "${numbers.get(f.number)}".`, f.line, tree.file);
        numbers.set(f.number, f.name);
        if (item.reserved.some((r) => f.number >= r.from && f.number <= r.to)) throw new ProtoError(`Field "${f.name}" uses reserved number ${f.number}.`, f.line, tree.file);
        if (item.reservedNames.some((r) => r.name === f.name)) throw new ProtoError(`Field name "${f.name}" is reserved.`, f.line, tree.file);
      }
      for (const n of item.nested) walk(tree, n, full);
    }
    if (item.kind === 'service') {
      const names = new Set();
      for (const m of item.methods) {
        if (names.has(m.name)) throw new ProtoError(`"${m.name}" is already defined in "${full}".`, m.line, tree.file);
        names.add(m.name);
      }
    }
  };
  for (const tree of trees) for (const item of tree.items) walk(tree, item, tree.pkg);

  const own = new Map(trees.map((t) => [t.file, t]));
  for (const tree of trees) {
    for (const { path, line } of tree.imports)
      if (!GOOGLE[path] && !own.has(path)) throw new ProtoError(`${path}: File not found.`, line, tree.file);
    const imported = new Set(tree.imports.flatMap((i) => GOOGLE[i.path] ?? []));
    const resolve = (typeName, scope, line, want) => {
      const absolute = typeName.startsWith('.');
      const bare = absolute ? typeName.slice(1) : typeName;
      const scopes = absolute ? [''] : scope.split('.').map((_, i, a) => a.slice(0, a.length - i).join('.')).concat('');
      for (const s of scopes) {
        const full = s ? `${s}.${bare}` : bare;
        const kind = imported.has(full) ? (full.endsWith('NullValue') ? 'enum' : 'message') : defined.get(full);
        if (!kind || kind === 'value') continue;
        if (want === 'message' && kind !== 'message') throw new ProtoError(`"${typeName}" is not a message type.`, line, tree.file);
        if (kind === 'service') throw new ProtoError(`"${typeName}" is not a type.`, line, tree.file);
        return;
      }
      const home = Object.entries(GOOGLE).find(([, types]) => types.includes(bare));
      if (home) throw new ProtoError(`"${bare}" seems to be defined in "${home[0]}", which is not imported. To use it here, please add the necessary import.`, line, tree.file);
      const known = [...SCALARS, ...[...defined].filter(([, k]) => k === 'message' || k === 'enum').map(([n]) => n.split('.').pop())];
      const close = known.map((n) => [near(bare.toLowerCase(), n.toLowerCase()), n]).sort((a, b) => a[0] - b[0])[0];
      const hint = { int: 'int32 or int64', integer: 'int32 or int64', number: 'int32, int64 or double', boolean: 'bool', long: 'int64', date: 'google.protobuf.Timestamp', Date: 'google.protobuf.Timestamp', timestamp: 'google.protobuf.Timestamp', String: 'string' }[bare] ?? (close && close[0] <= 2 ? close[1] : null);
      throw new ProtoError(`"${typeName}" is not defined.${hint ? ` Did you mean ${hint}?` : ''}`, line, tree.file);
    };
    const check = (item) => {
      if (item.kind === 'message') {
        for (const f of item.fields) if (!SCALARS.has(f.type)) resolve(f.type, item.full, f.typeLine);
        item.nested.forEach(check);
      }
      if (item.kind === 'service')
        for (const m of item.methods) for (const side of [m.request, m.response]) resolve(side.type, item.full, side.line, 'message');
    };
    tree.items.forEach(check);
  }
}

/**
 * Reads the .proto files (`[{ name, text }]`): `{ root, trees }`, the protobufjs
 * root and our own trees. Throws a ProtoError with the line in the editor.
 */
export function readProtos(files) {
  const trees = files.map((f) => read(f.text, f.name));
  validate(trees);
  const root = new protobuf.Root();
  for (const path of new Set(trees.flatMap((t) => t.imports.map((i) => i.path)))) {
    const common = protobuf.common.get(path);
    if (common) root.addJSON(common.nested);
  }
  for (const f of files) {
    try {
      protobuf.parse(f.text, root, { keepCase: false });
    } catch (e) {
      const line = /line (\d+)/.exec(e.message);
      throw new ProtoError(e.message.replace(/\s*\((?:[^()]*, )?line \d+\)/, ''), line ? Number(line[1]) : null, f.name);
    }
  }
  root.resolveAll();
  return { root, trees };
}

/** Every message of the trees by full name, with its fields: what a check asks about. */
export function messagesOf(trees) {
  const out = {};
  const walk = (item) => {
    if (item.kind === 'message') {
      out[item.full] = item;
      item.nested.forEach(walk);
    }
  };
  trees.forEach((t) => t.items.forEach(walk));
  return out;
}

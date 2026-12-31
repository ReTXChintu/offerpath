// YAML the way kubectl reads it: several documents in one file, the YAML 1.1
// words (an unquoted `yes`, `on` or `no` is a boolean), and the line of any path.
import YAML from 'yaml';

/** YAML 1.1 as kubectl's reader has it: without the "22:22 is a number" times and the date type. */
const OPTIONS = {
  version: '1.1',
  prettyErrors: false,
  uniqueKeys: true,
  merge: true,
  customTags: (tags) =>
    tags.filter((t) => t.format !== 'TIME' && t.tag !== 'tag:yaml.org,2002:timestamp'),
};

function friendly(e) {
  const msg = String(e.message ?? e).split('\n')[0].replace(/[.:]$/, '');
  if (e.code === 'TAB_AS_INDENT' || /\btabs?\b/i.test(msg))
    return 'found character that cannot start any token (a tab: YAML indents with spaces, 2 per level)';
  if (e.code === 'DUPLICATE_KEY') return `${msg}: a key can appear only once in the same map`;
  if (e.code === 'BAD_INDENT' || /indent/i.test(msg))
    return `${msg}: items at the same level must start in the same column`;
  if (e.code === 'MISSING_CHAR' || e.code === 'BLOCK_AS_IMPLICIT_KEY')
    return `${msg}: is a colon, a dash or a closing quote missing?`;
  return msg;
}

/**
 * The documents of one file: `{ docs: [{ data, line(path), has(path), style(path) }], error }`.
 * Lines are the editor's lines: `offset` is how many lines of the buffer come before the file.
 */
export function readYaml(text, { offset = 0 } = {}) {
  const lc = new YAML.LineCounter();
  let parsed;
  try {
    parsed = YAML.parseAllDocuments(String(text ?? ''), { ...OPTIONS, lineCounter: lc });
  } catch (e) {
    return { docs: [], error: { line: offset + 1, message: e.message } };
  }
  const list = Array.isArray(parsed) ? parsed : [];
  const lineAt = (pos) => lc.linePos(pos).line + offset;
  const docs = [];
  for (const doc of list) {
    if (doc.errors.length) {
      const e = doc.errors[0];
      return { docs: [], error: { line: lineAt(e.pos?.[0] ?? 0), message: friendly(e) } };
    }
    let data;
    try {
      data = doc.toJS({ maxAliasCount: 100 });
    } catch (e) {
      return { docs: [], error: { line: offset + 1, message: e.message } };
    }
    if (data === null || data === undefined) continue; // only comments, or nothing between two ---
    const node = (path) => (path.length ? doc.getIn(path, true) : doc.contents);
    const pair = (path) => {
      const parent = node(path.slice(0, -1));
      return parent?.items?.find?.((p) => String(p.key?.value ?? p.key) === String(path.at(-1))) ?? null;
    };
    docs.push({
      data,
      has: (path) => doc.hasIn(path),
      style: (path) => node(path)?.type ?? null,
      /** The line of a path, or of the deepest part of it that exists. */
      line(path = []) {
        for (let n = path.length; n >= 0; n--) {
          const p = path.slice(0, n);
          const key = n && typeof p.at(-1) !== 'number' ? pair(p)?.key : null;
          const target = key?.range ? key : node(p);
          if (target?.range) return lineAt(target.range[0]);
        }
        return offset + 1;
      },
    });
  }
  return { docs, error: null };
}

export const toYaml = (value) => YAML.stringify(value, { version: '1.1', lineWidth: 0 });

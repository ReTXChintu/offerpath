// The unified highlighter, simplified: sentences around the matches, up to
// fragment_size characters; a sentence longer than that is not cut.
import { notModelled, xcontent } from './errors.mjs';
import { distance } from './query.mjs';

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
const KNOWN = ['pre_tags', 'post_tags', 'fields', 'fragment_size', 'number_of_fragments', 'require_field_match', 'no_match_size', 'encoder', 'order', 'type', 'matched_fields'];

/** What a query looks for in one field: words (as tests) and phrases (lists of words). */
function wanted(node, field, index, any) {
  const words = [];
  const phrases = [];
  const f = index.fields.get(field);
  const analyse = (text, name) => (f.type === 'text' ? index.analysis.get(name ?? f.def.search_analyzer ?? f.def.analyzer ?? 'standard')(String(text)).map((t) => t.token) : [String(text)]);
  const about = (name) => any || name === field;
  const fuzzy = (term, o) => {
    const s = String(o.fuzziness).toUpperCase();
    const n = s.startsWith('AUTO') ? (term.length < 3 ? 0 : term.length < 6 ? 1 : 2) : Number(s);
    return (t) => distance(term, t) <= n;
  };
  const match = (text, o = {}, last = false) => {
    const tokens = analyse(text, o.analyzer);
    tokens.forEach((term, i) => words.push(last && i === tokens.length - 1 ? (t) => t.startsWith(term) : o.fuzziness === undefined ? (t) => t === term : fuzzy(term, o)));
  };
  const walk = (n) => {
    if (!n) return;
    const { kind, body, value } = n;
    if (kind === 'bool') for (const c of [...n.must, ...n.filter, ...n.should]) walk(c);
    else if (kind === 'dis_max') n.queries.forEach(walk);
    else if (kind === 'constant_score') walk(n.filter);
    else if (kind === 'function_score') walk(n.query);
    else if (kind === 'multi_match' || kind === 'combined_fields') {
      const names = [].concat(body.fields).map((x) => x.split('^')[0]);
      if (!any && !names.some((x) => x === field || (x.includes('*') && new RegExp(`^${x.replaceAll('.', '\\.').replaceAll('*', '.*')}$`).test(field)))) return;
      if (body.type?.startsWith('phrase')) phrases.push(analyse(body.query));
      else match(body.query, body, body.type === 'bool_prefix');
    } else if (!n.field || !about(n.field)) return;
    else if (kind === 'match') match(value, body);
    else if (kind === 'match_bool_prefix' || kind === 'match_phrase_prefix') match(value, body, true);
    else if (kind === 'match_phrase') phrases.push(analyse(value, body.analyzer));
    else if (kind === 'term') words.push((t) => t === String(value));
    else if (kind === 'terms') words.push((t) => n.values.map(String).includes(t));
    else if (kind === 'prefix') words.push((t) => t.startsWith(String(value)));
    else if (kind === 'fuzzy') words.push(fuzzy(String(value), { fuzziness: body.fuzziness ?? 'AUTO' }));
    else if (kind === 'wildcard') words.push((t) => new RegExp(`^${String(value).replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*').replaceAll('?', '.')}$`).test(t));
  };
  walk(node);
  return { words, phrases };
}
const escapeHtml = (s) => s.replace(/[&<>"'/]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;', '/': '&#x2F;' })[c]);

/** The `highlight` object of one hit, or undefined. `valuesOf(field)` gives the texts of the source. */
export function highlight(spec, node, index, valuesOf) {
  for (const k of Object.keys(spec)) if (!KNOWN.includes(k)) throw xcontent(`[highlight] unknown field [${k}]`);
  const list = Array.isArray(spec.fields) ? spec.fields.flatMap((f) => Object.entries(f)) : Object.entries(spec.fields ?? {});
  const out = {};
  for (const [pattern, own] of list) {
    const o = { ...spec, ...own };
    if (o.type && o.type !== 'unified') throw notModelled(`the highlighter [${o.type}]`);
    if (o.matched_fields) throw notModelled('matched_fields');
    const names = pattern.includes('*') ? [...index.fields.keys()].filter((n) => new RegExp(`^${pattern.replaceAll('.', '\\.').replaceAll('*', '.*')}$`).test(n)) : [pattern];
    for (const name of names) {
      const f = index.fields.get(name);
      if (!f || (f.type !== 'text' && f.type !== 'keyword')) continue;
      const { words, phrases } = wanted(node, name, index, String(o.require_field_match) === 'false');
      const [pre, post] = [[].concat(o.pre_tags ?? '<em>')[0], [].concat(o.post_tags ?? '</em>')[0]];
      const encode = o.encoder === 'html' ? escapeHtml : (s) => s;
      const size = Number(o.fragment_size ?? 100);
      const count = Number(o.number_of_fragments ?? 5);
      const made = [];
      for (const text of valuesOf(f.parent && !index.fields.get(name).def.copy ? f.parent : name)) {
        const tokens = f.type === 'text' ? index.analysis.get(f.def.analyzer ?? 'standard')(text) : [{ token: text, start_offset: 0, end_offset: text.length, position: 0 }];
        const marks = tokens.filter((t) => words.some((w) => w(t.token)));
        for (const p of phrases)
          for (const t of tokens.filter((x) => x.token === p[0])) {
            const run = p.map((term, i) => tokens.find((x) => x.position === t.position + i && x.token === term));
            if (run.every(Boolean)) marks.push(...run);
          }
        const spots = [...new Map(marks.map((t) => [`${t.start_offset}-${t.end_offset}`, [t.start_offset, t.end_offset]])).values()].sort((a, b) => a[0] - b[0] || b[1] - a[1]).filter(([s], i, a) => i === 0 || s >= a[i - 1][1]);
        const paint = (from, to) => {
          let s = '';
          let at = from;
          for (const [a, b] of spots) {
            if (a < from || b > to) continue;
            s += `${encode(text.slice(at, a))}${pre}${encode(text.slice(a, b))}${post}`;
            at = b;
          }
          return (s + encode(text.slice(at, to))).trim();
        };
        if (!spots.length) {
          if (o.no_match_size && !made.length) made.push(encode(text.slice(0, Number(o.no_match_size))));
          continue;
        }
        if (count === 0) {
          made.push(paint(0, text.length));
          continue;
        }
        const parts = [...sentences.segment(text)].map((x) => [x.index, x.index + x.segment.length]);
        for (let i = 0; i < parts.length && made.length < count; i++) {
          if (!spots.some(([a]) => a >= parts[i][0] && a < parts[i][1])) continue;
          const [from] = parts[i];
          let [, to] = parts[i];
          while (i + 1 < parts.length && parts[i + 1][1] - from <= size) to = parts[++i][1];
          made.push(paint(from, to));
        }
      }
      if (made.length) out[name] = made;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

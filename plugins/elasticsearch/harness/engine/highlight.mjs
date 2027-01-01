// The unified highlighter: passages of whole sentences around the matches, up
// to fragment_size characters, cut at words when a sentence is longer. With
// fewer fragments than passages, the best-scored ones are shown, in their order.
import { notModelled, xcontent } from './errors.mjs';
import { distance } from './query.mjs';

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
const wordBreaks = new Intl.Segmenter('en', { granularity: 'word' });
const breaksOf = (segmenter, text) => [...[...segmenter.segment(text)].map((x) => x.index), text.length];

/** The passages that hold the matches, as Elasticsearch's bounded sentence scanner cuts them. */
function passages(text, spots, max) {
  const ends = breaksOf(sentences, text);
  const words = breaksOf(wordBreaks, text);
  const following = (list, at) => list.find((b) => b > at) ?? text.length;
  const out = [];
  let window = [0, -1];
  let [start, end] = [0, -1];
  for (const [from] of spots) {
    if (from < end) continue;
    if (from > window[0] && from < window[1]) [start, end] = [end, window[1]];
    else {
      start = ends.findLast((b) => b <= from) ?? 0;
      end = following(ends, from);
      for (let next = following(ends, end); end < text.length && next - start <= max; next = following(ends, end)) end = next;
      window = [start, end];
    }
    if (end - start > max) {
      if (from - max > start) start = Math.max(start, following(words, from - max));
      const left = Math.max(0, max - (from - start));
      if (from + left < window[1]) end = Math.min(window[1], following(words, from + left));
    }
    out.push([start, end]);
  }
  return out;
}
/** Lucene's PassageScorer: BM25 over passages, with a bonus for the beginning of the text. */
function passageScore([start, end], found, length) {
  const [k1, b, pivot] = [1.2, 0.75, 87];
  const counts = (list) => Map.groupBy(list, (x) => x[2]);
  const all = counts(found);
  let score = 0;
  for (const [word, list] of counts(found.filter(([a]) => a >= start && a < end))) {
    const weight = (k1 + 1) * Math.log(1 + (1 + length / pivot + 0.5) / (all.get(word).length + 0.5));
    score += (weight * list.length) / (list.length + k1 * (1 - b + b * ((end - start) / pivot)));
  }
  return score * (1 + 1 / Math.log(pivot + start));
}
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
        const marks = tokens.filter((t) => words.some((w) => w(t.token))).map((t) => [t.start_offset, t.end_offset, t.token]);
        for (const p of phrases)
          for (const t of tokens.filter((x) => x.token === p[0])) {
            const run = p.map((term, i) => tokens.find((x) => x.position === t.position + i && x.token === term));
            if (run.every(Boolean)) marks.push([run[0].start_offset, run.at(-1).end_offset, p.join(' ')]);
          }
        // One mark for each place; a longer one swallows those inside it.
        const spots = marks.sort((x, y) => x[0] - y[0] || y[1] - x[1]).reduce((list, m) => (list.length && m[0] < list.at(-1)[1] ? list : [...list, m]), []);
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
        passages(text, spots, size)
          .map((p) => ({ p, score: passageScore(p, spots, text.length) }))
          .sort((x, y) => y.score - x.score)
          .slice(0, count - made.length)
          .sort((x, y) => x.p[0] - y.p[0])
          .forEach(({ p }) => made.push(paint(...p)));
      }
      if (made.length) out[name] = made;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

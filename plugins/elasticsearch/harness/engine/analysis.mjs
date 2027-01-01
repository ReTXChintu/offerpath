// Analysis chains: character filters, a tokenizer, token filters, as Lucene
// runs them. A token has start_offset, end_offset, type, position and
// (in a graph of multi-word synonyms) positionLength.
import { illegal, notModelled } from './errors.mjs';
import { minimalEnglish, porter } from './stem.mjs';

export const ENGLISH_STOP = 'a an and are as at be but by for if in into is it no not of on or such that the their then there these they this to was will with'.split(' ');

const tok = (token, start, type, position) => ({ token, start_offset: start, end_offset: start + token.length, type, position });

/**
 * Word boundaries of Unicode (UAX #29) as Lucene's StandardTokenizer applies
 * them: letters and digits together, `.` and `'` inside a word, `,` and `.`
 * inside a number; each Chinese and hiragana character is a word of its own.
 * (Intl.Segmenter looks words up in a dictionary there, so it can't be used.)
 */
const LETTER = String.raw`(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])\p{L}\p{M}*)`;
const WORD = new RegExp(
  [
    String.raw`[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)[\p{Emoji_Modifier}\uFE0F]*(?:\u200D\p{Extended_Pictographic}[\p{Emoji_Modifier}\uFE0F]*)*`,
    String.raw`\p{Pc}*(?:${LETTER}|\p{Nd})(?:${LETTER}|\p{Nd}|\p{Pc}|(?<=\p{L}\p{M}*)[.'’:·‧](?=\p{L})|(?<=\p{Nd})[.,;'’](?=\p{Nd}))*`,
    String.raw`[\p{Script=Katakana}ー]+`,
    String.raw`[\p{Script=Han}\p{Script=Hiragana}]`,
  ].map((p) => `(${p})`).join('|'),
  'gu',
);
function standard(text, { max_token_length: max = 255 } = {}) {
  const out = [];
  for (const m of text.matchAll(WORD)) {
    const [word, emoji, letters, katakana] = m;
    const type = emoji ? '<EMOJI>' : letters ? (/\p{L}/u.test(word) ? '<ALPHANUM>' : '<NUM>') : katakana ? '<KATAKANA>' : /\p{Script=Han}/u.test(word) ? '<IDEOGRAPHIC>' : '<HIRAGANA>';
    for (let i = 0; i < word.length; i += max) out.push(tok(word.slice(i, i + max), m.index + i, type, out.length));
  }
  return out;
}
const byRegex = (re, type = 'word') => (text) => [...text.matchAll(re)].map((m, i) => tok(m[0], m.index, type, i));

const CHAR_CLASSES = {
  letter: /\p{L}/u,
  digit: /\p{Nd}/u,
  whitespace: /\s/u,
  punctuation: /\p{P}/u,
  symbol: /\p{S}/u,
};
/** Runs of the characters in `token_chars` (all characters when it is empty). */
function runs(text, classes = []) {
  if (!classes.length) return [{ text, at: 0 }];
  for (const c of classes) if (!CHAR_CLASSES[c]) throw illegal(`Unknown token type: '${c}', must be one of [letter, digit, whitespace, punctuation, symbol, custom]`);
  const out = [];
  let from = -1;
  const chars = [...text];
  let at = 0;
  for (const ch of [...chars, null]) {
    const inside = ch !== null && classes.some((c) => CHAR_CLASSES[c].test(ch));
    if (inside && from < 0) from = at;
    if (!inside && from >= 0) {
      out.push({ text: text.slice(from, at), at: from });
      from = -1;
    }
    at += ch?.length ?? 0;
  }
  return out;
}
function gramSizes(name, def, edge) {
  const min = Number(def.min_gram ?? 1);
  const max = Number(def.max_gram ?? 2);
  if (min > max) throw illegal('minGram must not be greater than maxGram');
  if (min < 1) throw illegal('minGram must be greater than zero');
  // The index setting max_ngram_diff is 1 unless somebody raises it.
  if (!edge && max - min > Number(def.maxDiff ?? 1))
    throw illegal(`The difference between max_gram and min_gram in NGram Tokenizer must be less than or equal to: [${def.maxDiff ?? 1}] but was [${max - min}]. This limit can be set by changing the [index.max_ngram_diff] index level setting.`);
  return [min, max];
}

const TOKENIZERS = {
  standard: (def) => (text) => standard(text, def),
  keyword: () => (text) => (text.length ? [tok(text, 0, 'word', 0)] : []),
  whitespace: () => byRegex(/\S+/gu),
  letter: () => byRegex(/\p{L}+/gu),
  lowercase: () => (text) => byRegex(/\p{L}+/gu)(text).map((t) => ({ ...t, token: t.token.toLowerCase() })),
  pattern: (def) => {
    const re = new RegExp(def.pattern ?? '\\W+', 'gu');
    const group = Number(def.group ?? -1);
    if (group > 0) throw notModelled('the `group` setting of the pattern tokenizer');
    if (group === 0) return byRegex(re);
    return (text) => {
      const out = [];
      let from = 0;
      for (const m of [...text.matchAll(re), { index: text.length, 0: '' }]) {
        if (m.index > from) out.push(tok(text.slice(from, m.index), from, 'word', out.length));
        from = m.index + m[0].length;
      }
      return out;
    };
  },
  edge_ngram: (def) => {
    const [min, max] = gramSizes('edge_ngram', def, true);
    return (text) => {
      const out = [];
      for (const run of runs(text, def.token_chars))
        for (let n = min; n <= Math.min(max, run.text.length); n++) out.push(tok(run.text.slice(0, n), run.at, 'word', out.length));
      return out;
    };
  },
  ngram: (def) => {
    const [min, max] = gramSizes('ngram', def, false);
    return (text) => {
      const out = [];
      for (const run of runs(text, def.token_chars))
        for (let i = 0; i < run.text.length; i++)
          for (let n = min; n <= max && i + n <= run.text.length; n++) out.push(tok(run.text.slice(i, i + n), run.at + i, 'word', out.length));
      return out;
    };
  },
};
const OTHER_TOKENIZERS = ['uax_url_email', 'path_hierarchy', 'classic', 'thai', 'char_group', 'simple_pattern', 'simple_pattern_split'];

const FOLD = { ß: 'ss', ẞ: 'SS', æ: 'ae', Æ: 'AE', œ: 'oe', Œ: 'OE', ø: 'o', Ø: 'O', đ: 'd', Đ: 'D', ð: 'd', Ð: 'D', þ: 'th', Þ: 'TH', ł: 'l', Ł: 'L', ı: 'i', ħ: 'h', Ħ: 'H', '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-' };
export const asciiFold = (s) =>
  // eslint-disable-next-line no-control-regex -- "is it plain ASCII?"
  /^[\x00-\x7f]*$/.test(s) ? s : s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\x00-\x7f]/gu, (c) => FOLD[c] ?? c);

const mapTokens = (fn) => (tokens) => tokens.map((t) => ({ ...t, token: fn(t.token) }));
const keep = (fn) => (tokens) => tokens.filter((t) => fn(t.token));
const listOf = (v) => (v === undefined ? [] : Array.isArray(v) ? v.map(String) : String(v).split(',').map((s) => s.trim()).filter(Boolean));
function stopWords(v) {
  if (v === undefined || v === '_english_') return ENGLISH_STOP;
  if (v === '_none_') return [];
  if (typeof v === 'string' && /^_\w+_$/.test(v)) throw notModelled(`the stop word list ${v}`, 'It has _english_ and your own lists.');
  return listOf(v).flatMap((w) => (w === '_english_' ? ENGLISH_STOP : [w]));
}

const STEMMERS = {
  english: porter,
  porter,
  minimal_english: minimalEnglish,
  possessive_english: (w) => w.replace(/['’\uFF07][sS]$/u, ''),
};
const stemmer = (def) => {
  const name = def.language ?? def.name ?? 'porter';
  if (!STEMMERS[name]) throw notModelled(`the stemmer [${name}]`, `It has ${Object.keys(STEMMERS).join(', ')}.`);
  return mapTokens(STEMMERS[name]);
};

function parseSynonyms(def, before, name) {
  const rules = new Map();
  const words = (text) => {
    const tokens = before(text.trim()).map((t) => t.token);
    if (!tokens.length) throw illegal('failed to build synonyms', { caused_by: { type: 'parse_exception', reason: `term: ${text.trim()} was completely eliminated by analyzer` } });
    return tokens;
  };
  const add = (input, output, original) => {
    const key = input.join('\u0000');
    const rule = rules.get(key) ?? { input, outputs: [], original: false };
    if (!rule.outputs.some((o) => o.join('\u0000') === output.join('\u0000'))) rule.outputs.push(output);
    rule.original ||= original;
    rules.set(key, rule);
  };
  for (const line of listOf2(def.synonyms)) {
    const text = line.trim();
    if (!text || text.startsWith('#')) continue;
    const sides = text.split('=>');
    if (sides.length > 2) throw illegal('failed to build synonyms', { caused_by: { type: 'illegal_argument_exception', reason: 'more than one explicit mapping specified on the same line' } });
    const left = sides[0].split(',').map(words);
    if (sides.length === 2) {
      const right = sides[1].split(',').map(words);
      for (const l of left) for (const r of right) add(l, r, false);
    } else if (def.expand === false || def.expand === 'false') {
      for (const l of left) add(l, left[0], false);
    } else for (const l of left) for (const r of left) if (l !== r) add(l, r, true);
  }
  if (def.synonyms === undefined) {
    if (def.synonyms_set || def.synonyms_path) throw notModelled('synonym sets and synonym files', 'Write the rules in `synonyms`.');
    throw illegal(`synonym requires either \`synonyms\`, \`synonyms_set\` or \`synonyms_path\` to be configured`);
  }
  void name;
  return rules;
}
const listOf2 = (v) => (Array.isArray(v) ? v : v === undefined ? [] : [String(v)]);

/** Lucene's SynonymGraphFilter: the longest rule at each place; side paths get positions of their own. */
function synonyms(def, before, name) {
  const rules = parseSynonyms(def, before, name);
  const longest = Math.max(0, ...[...rules.values()].map((r) => r.input.length));
  const multi = [...rules.values()].some((r) => r.input.length > 1 || r.outputs.some((o) => o.length > 1));
  const filter = (tokens) => {
    const out = [];
    let shift = 0; // how far later tokens move because a side path was longer
    for (let i = 0; i < tokens.length; ) {
      let rule;
      let n = Math.min(longest, tokens.length - i);
      for (; n > 0; n--) {
        const run = tokens.slice(i, i + n);
        if (run.some((t, k) => k > 0 && t.position !== run[k - 1].position + 1)) continue;
        rule = rules.get(run.map((t) => t.token).join('\u0000'));
        if (rule) break;
      }
      const first = tokens[i];
      if (!rule) {
        out.push({ ...first, position: first.position + shift });
        i++;
        continue;
      }
      const run = tokens.slice(i, i + n);
      const start = first.position + shift;
      const span = { start_offset: first.start_offset, end_offset: run.at(-1).end_offset };
      const paths = rule.outputs.map((o) => o.map((token) => ({ token, ...span, type: 'SYNONYM' })));
      if (rule.original) paths.push(run);
      const inner = paths.reduce((sum, p) => sum + p.length - 1, 0);
      const end = start + inner + 1;
      let node = start;
      const made = [];
      for (const path of paths)
        path.forEach((t, k) => {
          const from = k === 0 ? start : node;
          const to = k === path.length - 1 ? end : (node += 1);
          made.push({ ...t, position: from, ...(to - from > 1 ? { positionLength: to - from } : {}) });
        });
      made.sort((a, b) => a.position - b.position);
      out.push(...made);
      shift += inner + 1 - n;
      i += n;
    }
    return out;
  };
  filter.multi = multi;
  filter.synonyms = true;
  return filter;
}

const FILTERS = {
  lowercase: () => mapTokens((s) => s.toLowerCase()),
  uppercase: () => mapTokens((s) => s.toUpperCase()),
  asciifolding: (def) =>
    def.preserve_original
      ? (tokens) => tokens.flatMap((t) => { const f = asciiFold(t.token); return f === t.token ? [t] : [{ ...t, token: f }, t]; })
      : mapTokens(asciiFold),
  trim: () => mapTokens((s) => s.trim()),
  reverse: () => mapTokens((s) => [...s].reverse().join('')),
  truncate: (def) => mapTokens((s) => s.slice(0, Number(def.length ?? 10))),
  length: (def) => keep((s) => s.length >= Number(def.min ?? 0) && s.length <= Number(def.max ?? 2147483647)),
  stop: (def) => {
    const lower = def.ignore_case === true || def.ignore_case === 'true';
    const words = new Set(stopWords(def.stopwords).map((w) => (lower ? w.toLowerCase() : w)));
    return keep((s) => !words.has(lower ? s.toLowerCase() : s));
  },
  unique: () => (tokens) => {
    const seen = new Set();
    return tokens.filter((t) => !seen.has(t.token) && seen.add(t.token));
  },
  stemmer,
  porter_stem: () => mapTokens(porter),
  edge_ngram: (def) => {
    const [min, max] = gramSizes('edge_ngram', def, true);
    return (tokens) =>
      tokens.flatMap((t) => {
        const chars = [...t.token];
        const grams = [];
        for (let n = min; n <= Math.min(max, chars.length); n++) grams.push({ ...t, token: chars.slice(0, n).join('') });
        if (def.preserve_original && (chars.length > max || chars.length < min)) grams.push(t);
        return grams;
      });
  },
  ngram: (def) => {
    const [min, max] = gramSizes('ngram', def, false);
    return (tokens) =>
      tokens.flatMap((t) => {
        const chars = [...t.token];
        const grams = [];
        for (let i = 0; i < chars.length; i++) for (let n = min; n <= max && i + n <= chars.length; n++) grams.push({ ...t, token: chars.slice(i, i + n).join('') });
        return grams;
      });
  },
  synonym: (def, before, name) => {
    const f = synonyms(def, before, name);
    if (f.multi) throw notModelled('the flat `synonym` filter for synonyms of several words', 'Use `synonym_graph` in a search analyzer: it gets them right, and it is what Elasticsearch recommends.');
    // The flat filter puts the original word first.
    return Object.assign((tokens) => f(tokens).sort((a, b) => a.position - b.position || (a.type === 'SYNONYM') - (b.type === 'SYNONYM')), { synonyms: true });
  },
  synonym_graph: synonyms,
};
/** These work on their own name only with settings of their own. */
const NEED_SETTINGS = { synonym: 1, synonym_graph: 1, length: 0 };
const OTHER_FILTERS = ['apostrophe', 'arabic_normalization', 'cjk_bigram', 'cjk_width', 'classic', 'common_grams', 'condition', 'decimal_digit', 'delimited_payload', 'dictionary_decompounder', 'elision', 'fingerprint', 'flatten_graph', 'hunspell', 'hyphenation_decompounder', 'keep_types', 'keep', 'keyword_marker', 'keyword_repeat', 'kstem', 'limit', 'min_hash', 'multiplexer', 'pattern_capture', 'pattern_replace', 'phonetic', 'predicate_token_filter', 'remove_duplicates', 'shingle', 'snowball', 'stemmer_override', 'word_delimiter', 'word_delimiter_graph'];

/**
 * A character filter changes the text, but tokens keep the offsets of the
 * original. `edit(text)` gives the pieces to replace as [from, to, replacement].
 */
const replacing = (edit) => ({ text, at }) => {
  let out = '';
  const places = [];
  const keep = (from, to) => {
    out += text.slice(from, to);
    for (let i = from; i < to; i++) places.push(at[i]);
  };
  let done = 0;
  for (const [from, to, by] of edit(text)) {
    keep(done, from);
    out += by;
    for (let i = 0; i < by.length; i++) places.push(at[from + Math.min(i, to - from - 1)]);
    done = to;
  }
  keep(done, text.length);
  return { text: out, at: [...places, at[text.length]] };
};
const byPattern = (re, by) => replacing((text) => [...text.matchAll(re)].map((m) => [m.index, m.index + m[0].length, by(m)]));
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' };
const BLOCKS = /^<\/?(?:p|div|br|hr|li|ul|ol|dl|dt|dd|h[1-6]|table|tr|td|th|section|article|blockquote|pre|form)\b/i;
const CHAR_FILTERS = {
  html_strip: () => byPattern(/<!--[\s\S]*?-->|<\/?[a-z][^>]*>|&(amp|lt|gt|quot|apos|#39|nbsp);/gi, (m) => (m[1] ? ENTITIES[m[1].toLowerCase()] : BLOCKS.test(m[0]) ? '\n' : '')),
  mapping: (def) => {
    const pairs = listOf2(def.mappings).map((line) => {
      const at = line.indexOf('=>');
      if (at < 0) throw illegal(`Invalid Mapping Rule : [${line}]`);
      return [line.slice(0, at).trim(), line.slice(at + 2).trim()];
    });
    if (!pairs.length) throw illegal('mapping requires either `mappings` or `mappings_path` to be configured');
    pairs.sort((a, b) => b[0].length - a[0].length);
    return replacing((text) => {
      const found = [];
      for (let i = 0; i < text.length; ) {
        const p = pairs.find(([from]) => from && text.startsWith(from, i));
        if (p) found.push([i, i + p[0].length, p[1]]);
        i += p ? p[0].length : 1;
      }
      return found;
    });
  },
  pattern_replace: (def) => {
    if (!def.pattern) throw illegal("pattern is missing for [pattern_replace] char filter of type 'pattern_replace'");
    const re = new RegExp(def.pattern, 'gu');
    return byPattern(re, (m) => String(def.replacement ?? '').replace(/\$(\d)/g, (_, n) => m[Number(n)] ?? ''));
  },
};

/** The analyzers Elasticsearch has without any settings. */
const BUILT_IN = {
  standard: (def) => chain([], TOKENIZERS.standard(def), [FILTERS.lowercase({}), ...(def.stopwords ? [FILTERS.stop({ stopwords: def.stopwords })] : [])]),
  simple: () => chain([], TOKENIZERS.lowercase({}), []),
  whitespace: () => chain([], TOKENIZERS.whitespace({}), []),
  keyword: () => chain([], TOKENIZERS.keyword({}), []),
  stop: (def) => chain([], TOKENIZERS.lowercase({}), [FILTERS.stop({ stopwords: def.stopwords })]),
  english: (def) =>
    chain([], TOKENIZERS.standard({}), [stemmer({ language: 'possessive_english' }), FILTERS.lowercase({}), FILTERS.stop({ stopwords: def.stopwords }), mapTokens(porter)]),
};
const OTHER_ANALYZERS = ['pattern', 'fingerprint', 'arabic', 'armenian', 'basque', 'bengali', 'brazilian', 'bulgarian', 'catalan', 'cjk', 'czech', 'danish', 'dutch', 'estonian', 'finnish', 'french', 'galician', 'german', 'greek', 'hindi', 'hungarian', 'indonesian', 'irish', 'italian', 'latvian', 'lithuanian', 'norwegian', 'persian', 'portuguese', 'romanian', 'russian', 'serbian', 'sorani', 'spanish', 'swedish', 'turkish', 'thai'];

function chain(charFilters, tokenizer, filters) {
  const run = (input) => {
    let tokens;
    if (charFilters.length) {
      let s = { text: String(input), at: Array.from({ length: String(input).length + 1 }, (_, i) => i) };
      for (const f of charFilters) s = f(s);
      tokens = tokenizer(s.text).map((t) => ({ ...t, start_offset: s.at[t.start_offset], end_offset: s.at[t.end_offset] }));
    } else tokens = tokenizer(String(input));
    for (const f of filters) tokens = f(tokens);
    return tokens;
  };
  run.multiSynonyms = filters.some((f) => f.multi);
  return run;
}

/** One index's analyzers, made from its `analysis` settings. */
export function createAnalysis(settings = {}, { maxNgramDiff } = {}) {
  const defs = (kind) => settings[kind] ?? {};
  const typeOf = (def, name, what) => {
    if (!def.type) throw illegal(`${what} [${name}] must specify either an analyzer type, or a tokenizer`);
    return def.type;
  };

  function part(kind, what, table, others, ref, ...rest) {
    let name = ref;
    let def = {};
    if (typeof ref === 'object') {
      def = ref;
      name = def.type;
    } else if (Object.hasOwn(defs(kind), ref)) {
      def = defs(kind)[ref];
      if (!def.type) throw illegal(`${what} [${ref}] must have a type associated with it`);
      name = def.type;
    } else if (ref === 'edge_ngram' && kind === 'filter') def = { min_gram: 1, max_gram: 1 }; // the ready-made one, without settings of its own
    else if (NEED_SETTINGS[ref]) throw illegal(`${what} [${ref}] needs settings of its own: define a ${what} under "${kind}" and use its name`);
    if (Object.hasOwn(table, name)) return table[name]({ ...def, maxDiff: maxNgramDiff }, ...rest);
    if (others.includes(name)) throw notModelled(`the ${what} [${name}]`, `It has ${Object.keys(table).join(', ')}.`);
    return null;
  }

  function custom(name, def) {
    const missing = (what, ref) => illegal(`Custom Analyzer [${name}] failed to find ${what} under name [${ref}]`);
    if (!def.tokenizer) throw illegal(`analyzer [${name}] must specify either an analyzer type, or a tokenizer`);
    const charFilters = listOf2(def.char_filter).map((r) => {
      const f = part('char_filter', 'char_filter', CHAR_FILTERS, [], r);
      if (!f) throw missing('char_filter', r);
      return f;
    });
    const tokenizer = part('tokenizer', 'tokenizer', TOKENIZERS, OTHER_TOKENIZERS, def.tokenizer);
    if (!tokenizer) throw missing('tokenizer', def.tokenizer);
    const filters = [];
    for (const r of listOf2(def.filter)) {
      const f = part('filter', 'filter', FILTERS, OTHER_FILTERS, r, chain(charFilters, tokenizer, [...filters]), r);
      if (!f) throw missing('filter', r);
      filters.push(f);
    }
    return chain(charFilters, tokenizer, filters);
  }

  const cache = new Map();
  /** The analyzer with this name, or undefined when the index has none. */
  function get(name) {
    if (cache.has(name)) return cache.get(name);
    let made;
    if (Object.hasOwn(defs('analyzer'), name)) {
      const def = defs('analyzer')[name];
      const type = def.type ?? (def.tokenizer ? 'custom' : typeOf(def, name, 'analyzer'));
      if (type === 'custom') made = custom(name, def);
      else if (Object.hasOwn(BUILT_IN, type)) made = BUILT_IN[type](def);
      else if (OTHER_ANALYZERS.includes(type)) throw notModelled(`the analyzer [${type}]`, `It has ${Object.keys(BUILT_IN).join(', ')} and your own.`);
      else throw illegal(`Unknown analyzer type [${type}] for [${name}]`);
    } else if (Object.hasOwn(BUILT_IN, name)) made = BUILT_IN[name]({});
    else if (OTHER_ANALYZERS.includes(name)) throw notModelled(`the analyzer [${name}]`, `It has ${Object.keys(BUILT_IN).join(', ')} and your own.`);
    cache.set(name, made);
    return made;
  }

  function normalizer(name) {
    const key = `normalizer ${name}`;
    if (cache.has(key)) return cache.get(key);
    const def = defs('normalizer')[name] ?? (name === 'lowercase' ? { filter: ['lowercase'] } : undefined);
    if (!def) return undefined;
    for (const f of listOf2(def.filter)) {
      const type = defs('filter')[f]?.type ?? f;
      if (!['lowercase', 'uppercase', 'asciifolding', 'trim'].includes(type)) throw illegal(`Custom normalizer [${name}] may not use filter [${f}]`);
    }
    const run = custom(name, { ...def, tokenizer: 'keyword' });
    const made = (s) => run(s)[0]?.token ?? '';
    cache.set(key, made);
    return made;
  }

  // As index creation does: every part is built once, so a mistake shows there.
  for (const name of Object.keys(defs('analyzer'))) get(name);
  for (const name of Object.keys(defs('normalizer'))) normalizer(name);
  for (const [name, def] of Object.entries(defs('filter'))) {
    if (!def.type) throw illegal(`filter [${name}] must have a type associated with it`);
    if (!Object.hasOwn(FILTERS, def.type) && !OTHER_FILTERS.includes(def.type)) throw illegal(`Unknown filter type [${def.type}] for [${name}]`);
  }
  for (const [name, def] of Object.entries(defs('tokenizer')))
    if (!Object.hasOwn(TOKENIZERS, def.type) && !OTHER_TOKENIZERS.includes(def.type)) throw illegal(`Unknown tokenizer type [${def.type}] for [${name}]`);

  return { get, normalizer, custom: (def) => custom('__custom__', def) };
}

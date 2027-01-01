// The Porter stemmer (1980) as Lucene's PorterStemFilter has it: what the
// `english` analyzer and the `stemmer` filter with language `english` use.

const isCons = (w, i) => {
  const c = w[i];
  if ('aeiou'.includes(c)) return false;
  return c === 'y' ? i === 0 || !isCons(w, i - 1) : true;
};
/** The number of vowel-consonant sequences: [C](VC)^m[V]. */
function measure(w) {
  let m = 0;
  let i = 0;
  while (i < w.length && isCons(w, i)) i++;
  for (;;) {
    while (i < w.length && !isCons(w, i)) i++;
    if (i >= w.length) return m;
    while (i < w.length && isCons(w, i)) i++;
    m++;
  }
}
const hasVowel = (w) => [...w].some((_, i) => !isCons(w, i));
const doubleCons = (w) => w.length > 1 && w.at(-1) === w.at(-2) && isCons(w, w.length - 1);
/** consonant-vowel-consonant at the end, the last one not w, x or y. */
const cvc = (w) => {
  const i = w.length - 1;
  if (i < 1) return false;
  if (i === 1) return false;
  return isCons(w, i) && !isCons(w, i - 1) && isCons(w, i - 2) && !'wxy'.includes(w[i]);
};

const STEP2 = [
  ['ational', 'ate'], ['tional', 'tion'], ['enci', 'ence'], ['anci', 'ance'], ['izer', 'ize'], ['bli', 'ble'],
  ['alli', 'al'], ['entli', 'ent'], ['eli', 'e'], ['ousli', 'ous'], ['ization', 'ize'], ['ation', 'ate'], ['ator', 'ate'],
  ['alism', 'al'], ['iveness', 'ive'], ['fulness', 'ful'], ['ousness', 'ous'], ['aliti', 'al'], ['iviti', 'ive'],
  ['biliti', 'ble'], ['logi', 'log'],
];
const STEP3 = [['icate', 'ic'], ['ative', ''], ['alize', 'al'], ['iciti', 'ic'], ['ical', 'ic'], ['ful', ''], ['ness', '']];
const STEP4 = ['al', 'ance', 'ence', 'er', 'ic', 'able', 'ible', 'ant', 'ement', 'ment', 'ent', 'ion', 'ou', 'ism', 'ate', 'iti', 'ous', 'ive', 'ize'];

export function porter(word) {
  let w = word;
  if (w.length < 3) return w;
  // Plurals, -ed, -ing.
  if (w.endsWith('s')) {
    if (w.endsWith('sses')) w = w.slice(0, -2);
    else if (w.endsWith('ies')) w = w.slice(0, -2);
    else if (!w.endsWith('ss')) w = w.slice(0, -1);
  }
  if (w.endsWith('eed')) {
    if (measure(w.slice(0, -3)) > 0) w = w.slice(0, -1);
  } else {
    const end = w.endsWith('ed') ? 2 : w.endsWith('ing') ? 3 : 0;
    if (end && hasVowel(w.slice(0, -end))) {
      w = w.slice(0, -end);
      if (/(at|bl|iz)$/.test(w)) w += 'e';
      else if (doubleCons(w)) {
        if (!/[lsz]$/.test(w)) w = w.slice(0, -1);
      } else if (measure(w) === 1 && cvc(w)) w += 'e';
    }
  }
  if (w.endsWith('y') && hasVowel(w.slice(0, -1))) w = `${w.slice(0, -1)}i`;
  for (const rules of [STEP2, STEP3]) {
    const rule = rules.filter(([s]) => w.endsWith(s)).sort((a, b) => b[0].length - a[0].length)[0];
    if (rule && measure(w.slice(0, -rule[0].length)) > 0) w = w.slice(0, -rule[0].length) + rule[1];
  }
  const suffix = STEP4.filter((s) => w.endsWith(s)).sort((a, b) => b.length - a.length)[0];
  if (suffix) {
    const stem = w.slice(0, -suffix.length);
    if (measure(stem) > 1 && (suffix !== 'ion' || /[st]$/.test(stem))) w = stem;
  }
  if (w.endsWith('e')) {
    const stem = w.slice(0, -1);
    const m = measure(stem);
    if (m > 1 || (m === 1 && !cvc(stem))) w = stem;
  }
  if (w.endsWith('ll') && measure(w) > 1) w = w.slice(0, -1);
  return w;
}

/** Lucene's EnglishMinimalStemmer: plurals only. */
export function minimalEnglish(w) {
  if (w.length < 3 || !w.endsWith('s')) return w;
  const before = w.at(-2);
  if (before === 'u' || before === 's') return w;
  if (before === 'e') {
    if (w.length > 3 && w.at(-3) === 'i' && w.at(-4) !== 'a' && w.at(-4) !== 'e') return `${w.slice(0, -3)}y`;
    if ('iaoe'.includes(w.at(-3))) return w;
  }
  return w.slice(0, -1);
}

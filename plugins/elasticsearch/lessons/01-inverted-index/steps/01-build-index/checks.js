export default async function check(ctx, t) {
  const { tokenize, buildIndex, search } = await ctx.load(['tokenize', 'buildIndex', 'search']);
  const words = await ctx.call('tokenize runs', () => tokenize('USB-C cable!'));
  t.equal(words, ['usb', 'c', 'cable'], 'Cut at every sign, lower case, no empty words');
  t.equal(tokenize('  Café, 2 metres  '), ['café', '2', 'metres'], 'Letters with accents and digits belong to words');

  const docs = [
    { id: 7, text: 'Wireless keyboard. A keyboard for travel' },
    { id: 2, text: 'Wireless mouse' },
    { id: 5, text: 'Keyboard, wired' },
    { id: 9, text: 'Travel mug' },
  ];
  const index = await ctx.call('buildIndex runs', () => buildIndex(docs));
  if (!t.ok(index instanceof Map && index.get('keyboard') instanceof Map, 'A Map of Maps', 'buildIndex should return a Map, with a Map for each term.')) return;
  t.equal([...index.get('keyboard')], [[7, 2], [5, 1]], '"keyboard" is twice in document 7 and once in 5');
  t.ok(!index.has('Keyboard') && !index.has(''), 'Only clean terms in the index', 'There is a term with upper case letters, or an empty one.');

  const find = (q) => ctx.call(`search for "${q}"`, () => search(index, q));
  t.equal(await find('keyboard'), [7, 5], 'One word finds its documents');
  t.equal(await find('travel keyboard'), [7], 'Two words: only documents with both');
  t.equal(await find('KEYBOARD, wireless!'), [7], 'The query is cut up like the documents');
  t.equal(await find('wireless chair'), [], 'A word nobody uses finds nothing');
  t.equal(await find('board'), [], 'Part of a word is not a word');
  t.equal(await find(' ? '), [], 'No words, no results');
  t.equal(search(index, 'wireless'), [7, 2], 'In the order the documents came in');
}

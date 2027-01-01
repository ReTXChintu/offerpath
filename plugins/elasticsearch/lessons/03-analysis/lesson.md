---
id: analysis
title: Analysers
order: 3
minutes: 24
interviewWeight: 3
topics: [elasticsearch, analyzers, tokenizer, stemming, synonyms, autocomplete, n-grams]
---

## step tokens
title: What is left of "C++"?
kind: predict
minutes: 4
answer: 3

### concept
An **analyser** turns text into terms, in three stages:

1. **Character filters** change the raw text: remove HTML, replace signs.
2. One **tokenizer** cuts it into tokens. `standard` follows the word rules of Unicode.
3. **Token filters** change, drop or add tokens: `lowercase`, `asciifolding` (ü → u), `stop` (drops "the", "and"), `stemmer` (developers → develop), synonyms.

The analyser of a `text` field runs twice: on the document when it is indexed, and on the search text. Both must end in the same terms. The default, `standard`, is the standard tokenizer plus `lowercase`, nothing else.

You never have to guess. `_analyze` shows the tokens:

```js
await client.indices.analyze({ analyzer: 'standard', text: 'The Quick-Brown Fox' });
// the, quick, brown, fox
```

It is the first thing to try when a search doesn't find what it should.

### interview
An analyser is a chain: character filters, one tokenizer, then token filters. It runs at index time and at search time, and both have to produce the same terms. When a document isn't found, I send the text and the query through the analyze API and compare the tokens; most of the time the reason is visible there.

### task
A job board indexes the title `Node.js & C++ developers (Wi-Fi)` with the default analyser. Which terms are in the index?

### choices
1. `node`, `js`, `c++`, `developers`, `wi-fi`
2. `node.js`, `c++`, `developer`, `wi`, `fi`
3. `node.js`, `&`, `c++`, `developers`, `wi-fi`
4. `node.js`, `c`, `developers`, `wi`, `fi`

### why
A full stop between two letters stays inside the word, so `node.js` is one token. `&`, `+` and the brackets are only separators: `C++` becomes `c`, exactly like `C#` and plain `C`. A hyphen separates too. Nothing is stemmed, because the default analyser doesn't do that.

So a search for "C++" finds every C and C# job. The next step repairs that.

## step analyzer
title: Build your own analyser
kind: code
lang: javascript
check: script
minutes: 8

### concept
You define an analyser in the **settings** of an index and use it by name in the mapping:

```js
settings: {
  analysis: {
    char_filter: { signs: { type: 'mapping', mappings: ['& => and'] } },
    filter: { plural: { type: 'stemmer', language: 'minimal_english' } },
    analyzer: {
      title_text: {
        type: 'custom',
        char_filter: ['signs'],
        tokenizer: 'standard',
        filter: ['lowercase', 'plural'],
      },
    },
  },
}
```

**The order counts.** Filters run from left to right. A stemmer or a stop word list works on lower-case words, so `lowercase` comes first. A character filter runs before the tokenizer: it is the only place where you can still see the plus signs.

**Stemming** cuts words down to a common stem, which need not be a word: `universities` and `universe` both become `univers`. You find more (better *recall*) and you find some wrong things (worse *precision*).

The analyser of a field can't be changed later for the documents that are already there. A new analyser means a new index and a reindex.

### interview
For a job search I'd build a custom analyser: a mapping character filter that turns C++ and C# into words before the tokenizer throws the signs away, then lowercase, ASCII folding for names with accents, and a stemmer so that plural and singular meet. The order matters. Since an analyser can't be changed for data that is already indexed, I test it with the analyze API first.

### task
Write `createJobs(client)`. It creates the index `jobs` with one `text` field, `title`, and an analyser of your own, so that these searches with `match` work:

- `c++`, `C++` and `c#` each find only jobs with exactly that language, not plain C;
- `developers` finds "developer", and the other way round;
- `zurich` finds "Zürich", and `ZÜRICH` does too.

### hints
1. Look at what the standard tokenizer does with each of these words. One of the three wishes has to be fulfilled before the tokenizer runs, the other two after it.
2. Replace the two languages by made-up words without special signs. People write them in upper and lower case, and the replacement is exact about that.
3. There is a ready-made filter for accents, and a stemmer for English. Put the change to lower case in front of them.

## step synonyms
title: Synonyms, at search time
kind: code
lang: javascript
check: script
minutes: 7

### concept
People search for "js", and the document says "JavaScript". A **synonym filter** puts both on the same place:

```js
filter: {
  words: {
    type: 'synonym_graph',
    synonyms: [
      'tv, television',         // each means the other
      'telly => television',    // one way: telly is replaced
      'ny, new york',           // several words work too
    ],
  },
}
```

Where should it run? A field can have two analysers: `analyzer` for indexing, and `search_analyzer` for the search text. Put synonyms **only into the search analyser**:

- a new synonym works at once for all documents; you don't have to reindex them;
- the index stays small, and word counts stay honest;
- synonyms of several words (`ny, new york`) work correctly only there. `synonym_graph` keeps "new york" together as a phrase.

Changing the list still needs the index to be closed and opened, or a synonym set through the synonyms API, which reloads the search analysers.

### interview
I apply synonyms at search time with a separate search analyser and the synonym_graph filter. Then I can change the list without reindexing, and multi-word synonyms are handled as phrases. At index time they would blow up the index, and every change would need a reindex.

### task
Write `createJobs(client)`: the index `jobs` with the text field `title`. Searches with `match` must treat these as the same:

- `js` and `javascript`
- `k8s` and `kubernetes`
- `ml` and `machine learning`

The **stored** terms stay as they are: "JS" is indexed as `js` only. Upper and lower case don't matter.

### hints
1. You need an analyser for searching that isn't the one for indexing. The mapping of a field has a separate setting for it.
2. Synonyms are written in lower case. What must happen to the search text before it is compared with them?
3. Once you name a search analyser for a field, you have to name the one for indexing as well. The default one is fine for that.

## step autocomplete
title: Autocomplete with edge n-grams
kind: code
lang: javascript
check: script
minutes: 5

### concept
Searching as you type means finding the *beginning* of words. **Edge n-grams** do the work when the document is indexed: with lengths from 2 to 5, `mouse` is stored as

`mo`, `mou`, `mous`, `mouse`

Finding "mou" is then a plain term lookup, the fastest thing there is. The price is a bigger index.

The classic mistake: the same analyser also runs on the **search** text. Then "mouse" is cut into `mo`, `mou`, … as well, and `mo` finds "monitor". The search text must stay whole, so the field needs a different `search_analyzer`.

`max_gram` is a limit, too: when somebody types more letters than that, the term doesn't exist. Choose it longer than most words.

Without n-grams there are `match_bool_prefix` (the last word counts as a beginning; works on any text field), the field type `search_as_you_type`, and the completion suggester, which is a separate, very fast structure in memory.

### interview
For autocomplete I index edge n-grams, so that a prefix is a normal term lookup. The search text must not be cut into n-grams, so I set a different search analyser. Otherwise typing "mouse" also finds everything that starts with "mo". For small data, match_bool_prefix does it without any change to the index.

### task
Write two functions.

- `createSuggest(client)` creates the index `suggest` with the text field `name`, ready for prefixes of **2 to 15** letters.
- `suggest(client, typed)` returns the names of at most **5** products, as an array of strings. **Every** word typed must be the beginning of a word in the name: `wire keyb` finds "Wireless keyboard", but not "Wireless mouse".

### hints
1. Build an analyser that cuts text into words and lower case first, and into beginnings at the end.
2. If "mouse" also finds "monitor", ask yourself which analyser the search text went through.
3. By default, a match query is happy with one of the words. Here all of them are needed.

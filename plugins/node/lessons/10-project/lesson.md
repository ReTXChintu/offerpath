---
id: project
title: "Mini project: a streaming CSV report"
order: 10
minutes: 14
interviewWeight: 2
topics: [node, node.js, streams, csv, readline, pipeline]
project: true
---

## concept
A finance team exports a CSV of expenses every night. It can have millions of rows, so you can't load it into memory. You build two pieces of a small reporting tool, using what you practised: streams, line splitting, `pipeline`, error handling and validation.

The file looks like this:

```text
date,category,amount
2026-01-02,food,125.50
2026-01-02,travel,980
2026-01-03,food,abc
```

## step csv-summary
title: Summarise a big CSV, line by line
kind: code
lang: javascript
check: script
minutes: 7

### concept
`node:readline` turns a stream into **lines** and gives you an **async iterator**:

```js
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

const rl = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
for await (const line of rl) {
  // one line at a time; memory stays flat
}
```

`crlfDelay: Infinity` treats `\r\n` as one line break. A missing file makes the loop throw (`ENOENT`), so the `await` rejects as it should.

Real data is dirty. Decide what a bad row is, **count** bad rows instead of crashing on the first one, and report the count, so someone can look at the source.

Money: add amounts as numbers, then round the totals at the end (`Math.round(x * 100) / 100`). In a real system you'd store **paise or cents as integers** to avoid floating point errors; the next step does that.

### interview
For large files I stream them line by line with readline's async iterator, so memory stays constant whatever the file size. I validate every row, count and skip the bad ones instead of failing the whole job, and report the counts. For money I keep integer minor units or round only at the end.

### task
Write `summarize(path)`. Stream the CSV at `path` and resolve with:

```js
{ rows: 3, badRows: 1, byCategory: { food: 125.5, travel: 980 } }
```

- the first line is the header: skip it;
- skip empty lines (they are neither rows nor bad rows);
- a row is **bad** if it doesn't have exactly 3 fields, the category is empty, or the amount is not a finite number; bad rows are counted in `badRows` and in nothing else;
- `rows` counts the good rows; `byCategory` sums their amounts, each total rounded to 2 decimals;
- a missing file rejects; read the file as a stream (no `readFile`).

### hints
1. Use readline over a read stream and loop with for await. Keep a flag or a counter so the first line is skipped as the header.
2. For each line, split on commas, check the field count, the category and the number, then add to the right total. Round every total once, after the loop.

## step csv-to-ndjson
title: Convert CSV to NDJSON with pipeline
kind: code
lang: javascript
check: script
minutes: 7

### concept
The next team wants the data as **NDJSON** (newline-delimited JSON: one JSON object per line), with amounts as integer **paise** (`125.50` → `12550`), ready for a bulk import into MongoDB or a data warehouse.

This time the output is a file too, so the whole job is a **pipeline** of streams:

```text
read stream → line splitter → row-to-JSON transform → write stream
```

`pipeline` connects them with backpressure (the writer slows the reader down when the disk is slow) and one promise that rejects if any part fails. A Transform can **skip** an item by calling the callback with nothing (`callback()`) instead of pushing.

Converting money: `Math.round(Number('125.50') * 100)` gives `12550`. The `Math.round` matters: `1.15 * 100` is `114.99999999999999` in floating point.

### interview
For a streaming conversion I build a pipeline: a read stream, a line splitter, a transform that validates each row and turns it into one JSON line, and a write stream. pipeline gives backpressure and a single promise that rejects if any stage fails. Money becomes integer minor units with Math.round to avoid floating point errors.

### task
Write `toNdjson(src, dest)`. Read the CSV `src` (same format as before) and write `dest`, one JSON object per **good** row:

```text
{"date":"2026-01-02","category":"food","amountPaise":12550}
```

- skip the header, empty lines and bad rows (same rules as before);
- resolve with `{ written, skipped }` (`skipped` = bad rows) once `dest` is fully written;
- reject if anything fails (a missing `src`);
- stream it end to end: no `readFile`, no `writeFile`, no collecting every line in an array first.

### hints
1. You already wrote a line splitter Transform in the streams lesson. Add a second Transform in object mode that turns a line into a JSON line, or skips it by calling the callback with no value.
2. Keep the written and skipped counters in the closure of that Transform, await the promise version of pipeline over all four streams, then return the counters.

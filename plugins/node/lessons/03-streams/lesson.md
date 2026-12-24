---
id: streams
title: Streams, pipeline and backpressure
order: 3
minutes: 22
interviewWeight: 3
topics: [node, node.js, streams, pipeline, backpressure, transform]
---

## concept
A stream handles data **in chunks**, one piece at a time, instead of loading everything into memory. A 5 GB log file, a video upload or a big CSV export goes through a few KB at a time, so memory stays flat.

There are four kinds:

| Kind | Example | You use |
|---|---|---|
| **Readable** | `fs.createReadStream`, an HTTP request | `for await (const chunk of stream)`, `.pipe()` |
| **Writable** | `fs.createWriteStream`, an HTTP response | `.write(chunk)`, `.end()` |
| **Duplex** | a TCP socket | both |
| **Transform** | `zlib.createGzip()`, your own parser | a Duplex that changes data on the way |

All of them are EventEmitters (`'data'`, `'end'`, `'error'`, `'finish'`, `'drain'`, `'close'`).

## step transform
title: Your first Transform stream
kind: code
lang: javascript
check: script
minutes: 5

### concept
A **Transform** gets chunks in, and pushes changed chunks out. You give it a `transform` function:

```js
import { Transform } from 'node:stream';

const reverse = new Transform({
  transform(chunk, encoding, callback) {
    // chunk is a Buffer by default
    callback(null, chunk.toString().split('').reverse().join(''));
  },
});
```

- Call `callback(null, data)` to push `data` out (or `this.push(data)` then `callback()`).
- Call `callback(err)` to fail the stream.
- **Always call the callback**, exactly once per chunk. If you forget, the stream stops and waits forever.

To test a stream, put it in a **pipeline**: `await pipeline(Readable.from(['ab', 'cd']), myTransform, someWritable)`.

### interview
A Transform stream is a duplex stream that changes data as it passes: it gets each chunk in its transform function and pushes the result with the callback. I always call the callback once per chunk, with an error if something fails, so the pipeline keeps moving and errors propagate.

### task
Write `upper()`. It returns a new Transform stream that turns every chunk of text into **UPPER CASE**. Chunks may arrive as strings or as Buffers.

### hints
1. Inside the transform function, the chunk is usually a Buffer. Turn it into a string first.
2. Push the upper-case string out by passing it as the second argument of the callback.

## step lines
title: Splitting lines across chunk boundaries
kind: code
lang: javascript
check: script
minutes: 6

### concept
Chunks are cut **anywhere**: in the middle of a line, even in the middle of a word. A chunk is not a line. This is the most common streaming bug:

```text
chunk 1: "id,name\n1,Asha\n2,Ra"
chunk 2: "vi\n3,Meera\n"
```

Splitting each chunk by `\n` on its own gives `"2,Ra"` and `"vi"` as two broken lines. The fix: keep the **unfinished last piece** of each chunk in a variable, and put it in front of the next chunk. At the very end, the `flush(callback)` function runs once: push what is left there.

A Transform can push **objects** instead of bytes: set `readableObjectMode: true`, then each `this.push(line)` is one item for the next stream.

(For files, `node:readline` with `createInterface({ input })` does this for you and gives an async iterator of lines. Knowing how to do it by hand is a favourite interview question.)

### interview
Chunks don't respect line boundaries, so a line splitter keeps the unfinished tail of each chunk in a buffer and prepends it to the next one, and pushes whatever is left in flush at the end. With readableObjectMode the transform emits one line per item. For files, readline does the same with an async iterator.

### task
Write `lines()`. It returns a Transform with `readableObjectMode: true` that pushes **one string per line**:

- lines are split on `\n`; a `\r` at the end of a line is removed (Windows files);
- a line cut between two chunks must come out whole;
- the last line is pushed even without a final `\n`;
- no empty item for the final `\n` itself.

### hints
1. Keep a buffer string in the closure. For each chunk, add the chunk to the buffer, split it, and keep the last piece back, because it may not be finished yet.
2. Push every complete piece. In flush, push the leftover only if it is not empty. Remove a carriage return at the end of each line before pushing.

## step backpressure
title: Backpressure: respect write() and 'drain'
kind: code
lang: javascript
check: script
minutes: 6

### concept
What if you write faster than the destination can take (a slow disk, a slow client)? A Writable keeps a **buffer**. `stream.write(chunk)` returns:

- `true`: fine, keep writing;
- `false`: the buffer is past its `highWaterMark` (16 KB by default for bytes). **Stop writing** and wait for the **`'drain'`** event, which fires when the buffer has emptied.

If you ignore `false` and keep writing in a loop, everything piles up in memory. Writing a million rows that way can use gigabytes. Respecting this signal is called **backpressure**: the slow side slows down the fast side.

`pipe()` and `pipeline()` do this for you. You only handle it yourself when you call `write()` in your own loop:

```js
if (!stream.write(chunk)) await once(stream, 'drain');
```

### interview
Backpressure is how a slow consumer slows down a fast producer. write returns false when the writable's buffer passes its highWaterMark, and I must wait for the drain event before writing more. pipe and pipeline handle it automatically; in my own write loops I await drain, otherwise memory grows without limit.

### task
Write `writeMany(stream, count)`. It writes the lines `"line 0\n"`, `"line 1\n"`, … up to `count - 1`, then ends the stream, and resolves once the stream has **finished**.

It must respect backpressure: when `write()` returns `false`, wait for `'drain'` before the next write. The check uses a slow stream and watches how big its buffer gets.

### hints
1. Make the function async and write in a loop. Look at what each write call returns.
2. When it returns false, await the drain event with the once helper from the events module. After the loop, end the stream and await its finish event the same way.

## step pipeline
title: pipeline(): errors and cleanup for free
kind: code
lang: javascript
check: script
minutes: 5

### concept
`a.pipe(b).pipe(c)` is the old way. It handles backpressure, but **not errors**: if `a` fails (file not found), `b` and `c` are not closed, the error may be unhandled, and a promise you wait on never settles. Open file handles leak.

`pipeline` from `node:stream/promises` fixes all of that:

```js
import { pipeline } from 'node:stream/promises';

await pipeline(
  createReadStream('in.log'),
  createGzip(),
  createWriteStream('in.log.gz'),
);
```

- it handles backpressure between every pair;
- if **any** stream fails, it destroys **all** of them and the promise **rejects** with that error;
- it resolves when the last stream has finished.

Use it for every chain of streams in production code: uploads to S3, gzip, CSV exports.

### interview
I use pipeline from stream/promises instead of chained pipe calls. It handles backpressure like pipe, but it also destroys every stream when one fails and gives me one promise that rejects with the error, so files and sockets are not leaked and the error is not lost.

### task
Write `gzipFile(src, dest)`: stream the file `src` through gzip into `dest`, and return a promise that resolves when `dest` is fully written and **rejects** if anything fails (for example, `src` does not exist). Stream it: don't read the whole file into memory.

### hints
1. You need three streams: a read stream for the source, the gzip transform from zlib, and a write stream for the destination.
2. Pass all three to the promise version of pipeline and return what it returns. It rejects on any error by itself.

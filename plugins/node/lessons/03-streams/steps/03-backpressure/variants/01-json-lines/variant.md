Write `writeJsonLines(stream, items)`. It writes each item of the array `items` as one line of JSON (`JSON.stringify(item) + "\n"`), in order, then ends the stream, and resolves once the stream has **finished**.

Respect backpressure: when `write()` returns `false`, wait for `'drain'` before writing the next item. The check uses a slow stream and watches its buffer.

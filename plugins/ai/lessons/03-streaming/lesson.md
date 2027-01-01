---
id: streaming
title: Stream an answer to the browser
order: 3
minutes: 19
interviewWeight: 3
topics: [llm, llm streaming, streaming llm responses]
---

## step read-stream
title: Read the stream
kind: code
lang: javascript
check: script
minutes: 9

### concept
A long answer can take 20 seconds. With **streaming** the first words show after a moment, and the user reads along. The total time is the same; the waiting **feels** much shorter. The number to watch is the **time to the first token**.

With `stream: true` the API answers with **server-sent events** (SSE): plain text over one open HTTP response, one event per block, with an empty line in between:

```text
data: {"choices":[{"index":0,"delta":{"content":"Your "}}]}

data: {"choices":[{"index":0,"delta":{"content":"refund"}}]}

data: [DONE]
```

Each event has a **delta**, a small piece to append. `[DONE]` says that this is really the end.

The trap is that the **network doesn't know about events**. What you read from the body is some bytes: half an event, three and a half events, or half of an `é`. So:

- decode with a `TextDecoder` in streaming mode, which keeps an unfinished character for the next chunk;
- keep a buffer and only handle **complete lines**;
- if the body ends without `[DONE]`, the answer **broke off**. Don't show it as a finished one.

Not every line is a piece of text. Lines that start with `:` are comments that keep the connection open. The first delta often has only the role. The last event before `[DONE]` can have an empty `choices` list, for example when it brings the token usage.

### interview
I stream when people wait for the text, because the time to the first token is what they feel. The API sends server-sent events, and network chunks don't match events, so I decode as a stream, buffer, and parse only complete lines. A stream that ends without its end marker is an error and not a short answer.

### task
Write the async generator `readText(body)`. `body` is what `fetch` gives you as `response.body`: an async iterable of byte chunks (`Uint8Array`).

- Yield each piece of text as soon as its line is complete.
- Skip everything that has no text: comments, empty lines, deltas without `content`, an empty `choices` list.
- Finish at `data: [DONE]`.
- If the body ends before that, throw an `Error` with the `code` `'BROKEN_OFF'`, after the pieces that did arrive.

### hints
1. Two buffers are at work: the decoder keeps half characters, and you keep the half line. After splitting at the line ends, the last part is not finished yet.
2. Optional chaining is enough to get past the events that have no text in them.

## step to-browser
title: Pass it on, and stop when nobody listens
kind: code
lang: javascript
check: script
minutes: 10

### concept
The browser must not call the model itself, because it would need your key. So your server sits in the middle: it reads the model's stream and writes its own SSE stream to the browser. Four things decide whether that is good:

1. **Status before text.** Once the first byte is out, the status is 200 for ever. If the model fails **before** the first piece, you can still send a proper 503. So wait for the first piece before you send the headers.
2. **Errors in the middle** have to travel inside the stream, as an event of their own. Send a sentence for the user, never the internal message.
3. **An end the browser can see.** Send a last event. Without one, a broken connection looks like a finished answer.
4. **Stop when the user leaves.** If somebody closes the tab, the model goes on writing, and you go on paying. The response's `close` event tells you; an `AbortController` stops the model.

In production, look for a proxy that **buffers**: nginx or a compression middleware may collect the whole answer first. Streaming then "works", and nobody sees it.

In the browser, `EventSource` reads such a stream, but only for a GET without own headers. With a POST you read `response.body`, as in the step before.

### interview
My server relays the model's stream as its own server-sent events, so the key stays on the server. I send the headers only when the first piece is there, so an early failure is still a real 503. Later errors become an event in the stream, and a final "done" event tells the browser that the answer is complete. When the client disconnects, I abort the model call, because otherwise I pay for text that nobody reads.

### task
Write `handler({ llm }, req, res)` for `GET /answer?q=…`. `llm.stream({ messages, signal })` is an async iterable of text pieces. It throws when the model fails, before the first piece or in the middle.

- Send the question as one user message.
- For each piece, write `data: {"text":"…"}` and an empty line, at once.
- After the last piece, write the event `done`: `event: done`, then `data: {}` and an empty line. Then end the response.
- The status is 200 and the content type `text/event-stream`. Send them only when the first piece is there.
- The model fails **before** the first piece: status 503 with the JSON body `{ "error": "Please try again later." }`.
- It fails **in the middle**: write the event `error` with `data: {"message":"The answer broke off."}` and end the response, without `done`.
- The browser disconnects: abort the model's stream and write nothing more.

### hints
1. `res.headersSent` answers the question "has something gone out already?" in the loop and in the catch.
2. The response emits `close` in both cases, when you ended it and when the browser went away. Aborting a stream that is over does no harm.
3. After an abort, the loop throws too. Then there is nobody left to tell, so check for it first in the catch.

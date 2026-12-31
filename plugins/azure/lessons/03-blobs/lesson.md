---
id: blobs
title: "Blob Storage with the real SDK"
order: 3
minutes: 32
interviewWeight: 3
topics: [azure blob storage, sas token, etag, access tiers, streaming upload]
---

## concept
From here on, your functions get ready clients as arguments, and the checks run them against Azurite, with an empty storage account each time.

## step first-upload
title: Containers, blobs and content types
kind: code
lang: javascript
check: script
minutes: 6

### concept
A **storage account** has a name that is unique in the world, because it is part of the address: `https://stfiles.blob.core.windows.net`. In it are **containers**, and in them **blobs**. Three clients follow the same path:

```js
const container = blobs.getContainerClient('reports');      // BlobServiceClient → ContainerClient
const blob = container.getBlockBlobClient('2026/q1.pdf');   // → BlockBlobClient
```

None of these lines sends a request. Only the methods do.

- There are no folders. `2026/q1.pdf` is one name with a slash in it. "Everything of 2026" is a listing with a **prefix**, and the filter runs on the server.
- Without a **content type** a blob is `application/octet-stream`, and a browser downloads it instead of showing it.
- `upload(body, length)` wants the length in **bytes**. For text with ₹ or é that is more than `text.length`. (Newer SDK versions count strings and buffers again by themselves, streams not.) `uploadData(buffer)` doesn't ask.
- A listing comes in pages; the SDK gives you an async iterator, so `for await` walks over all of them.
- Use `createIfNotExists` for containers in small tools. In a real system, Bicep makes the container once, and the app has no right to.

### interview
An account holds containers and a container holds blobs; folders are only prefixes in the name. In Node I go from BlobServiceClient to a container client to a block blob client, and only the final method calls the network. I set the content type on upload and list with a prefix, because then the server does the filtering.

### task
Write two functions. `blobs` is a `BlobServiceClient`.

- `saveInvoice(blobs, invoice)`: stores the invoice as JSON in the container `invoices` (make it when it is missing), under the name `<year>/<id>.json`, with the content type `application/json`. An invoice looks like `{ id: 'inv-7', year: 2026, customer: 'Café Asha', total: '₹1200' }`.
- `listInvoices(blobs, year)`: a list of `{ name, size }` for that year only, with the filter on the server.

### hints
1. The upload method takes an options object where the HTTP headers of the blob go; the content type is one of them, with a name that starts with "blob".
2. The container client's flat listing accepts a prefix. Each item has a name and properties, and the size is among the properties. Think about year 202 and year 2026: where does the prefix have to end?

## step streams
title: Big files without big memory
kind: code
lang: javascript
check: script
minutes: 7

### concept
An upload of 2 GB must not become a 2 GB `Buffer`. Ten of them at once would end the process. Streams move the file in pieces.

For a block blob, the SDK cuts the stream into **blocks**, sends several at the same time (Put Block), and at the end sends one list of them (Put Block List). Until that last request, **readers don't see the blob at all**, so a broken upload leaves no half file behind. S3 calls the same idea multipart upload.

```js
await blob.uploadStream(readable, blockSize, howManyAtOnce);
```

These two numbers are your memory limit: **block size × how many at once**. The defaults, 8 MB and 5, mean up to 40 MB for each upload.

For a download, `download()` gives you a response as soon as the headers are there, with the content as a Node stream in `readableStreamBody`. Connect it with `pipeline` from `node:stream/promises`, not with `.pipe()`: `pipeline` passes on errors and closes both ends when the browser goes away.

### interview
I never buffer whole files. uploadStream reads in blocks and commits them with a block list at the end, so memory is block size times concurrency, and a failed upload never shows a half file. Downloads go from readableStreamBody to the response through stream pipeline, which handles back-pressure and errors. If I can, I let the browser talk to storage directly with a short-lived SAS and keep my API out of the way.

### task
Files are in the container `videos`, which exists.

- `saveVideo(blobs, name, stream)`: uploads a Node readable stream, and never holds more than about **4 MB** of it in memory. If the stream fails, the function rejects.
- `sendVideo(blobs, name, writable)`: sends the blob to a writable stream (an HTTP response, for example) and resolves with `true` when all of it is written. If there is no such blob, it resolves with `false` and doesn't touch the stream.

### hints
1. For the upload one method call is enough. Choose the block size and the number of parallel blocks so that their product stays under the limit.
2. A missing blob makes the download reject with an error that has a status code. Look at that number, and let every other error through.
3. For the last part, there is a function in node:stream/promises that connects a readable and a writable and gives you a promise.

## step etags
title: Two writers, one blob
kind: code
lang: javascript
check: script
minutes: 7

### concept
Two workers read `state.json`, each changes something, each writes it back. The second write wipes out the first: a **lost update**. Nobody gets an error.

Every blob has an **ETag** that changes with each write. A request can carry a **condition**:

| Condition | Means | Otherwise |
|---|---|---|
| `ifMatch: etag` | write only if nobody has written since I read | 412 |
| `ifNoneMatch: '*'` | write only if there is no blob yet | 409 |

So you read, remember the ETag, and write with `ifMatch`. On a 412 you **read again and repeat your change on the new content**. This is **optimistic concurrency**: no lock, and a retry in the rare case of a collision. The same ETags exist in Table Storage and Cosmos DB, and `If-Match` in HTTP itself.

The other way is a **lease**, a lock on the blob for 15 to 60 seconds. It fits when the work takes long and must not run twice.

### interview
To avoid lost updates I use optimistic concurrency: I read the blob with its ETag and write with an if-match condition. If someone else was faster I get a 412, read again and apply my change to the new version, with a limit on the number of tries. For create-only I use if-none-match star. When the work itself must not run twice, I take a lease instead.

### task
Write `updateJson(blob, change)`. `blob` is a `BlockBlobClient` and `change` a function that gets the current value and returns the new one.

- Read the JSON, call `change(value)`, write the result back and return it.
- If somebody else wrote in between, start again with the new content. Give up after 20 tries.
- If the blob doesn't exist, the current value is `{}`. Also then nobody else's write may get lost.
- Errors from `change` pass through and nothing is written.

### hints
1. Everything goes into a loop. In one round: download, parse, change, upload with a condition. The download's answer carries the ETag next to the stream; or ask for the properties first, but then make sure the ETag belongs to the content you read.
2. There are two conditions, one for "the version I read" and one for "nothing was there". Pick by whether the download answered 404.
3. Losing the race shows as status 412, or 409 when both tried to create. Only these two mean "go round again".

## step share-link
title: A link that expires
kind: code
lang: javascript
check: script
minutes: 7

### concept
A customer should download one private file, for ten minutes, without an account in your directory. The answer is a **shared access signature (SAS)**: a normal address with a signed query string that says what is allowed, until when, and on what. S3 calls it a pre-signed URL.

There are three kinds. The difference is who signs:

- **User delegation SAS**: signed with a key that Entra ID gave to your app's identity. No account key is involved, it can do **no more than the identity itself**, and it lives at most 7 days. Use this one.
- **Service SAS** and **account SAS**: signed with an account key. They need the key in your app, and the only way to take one back is to change that key.

Rules for all of them: one blob instead of the container when one file is meant, only the permissions needed, a short life, HTTPS. Anybody who sees the link can use it, so keep links out of your logs.

Clocks differ a little between machines. A start time of "now" can lie in the server's future and give a 403 for the first minutes. Leave the start out where you can, or set it a few minutes back.

### interview
For a private download I return a user delegation SAS: my API checks the user, asks Entra ID for a delegation key through its managed identity, and signs a link for that one blob, read only, valid for some minutes. It needs no account key, and it can't do more than the identity may do. I set the start a few minutes back because of clock skew. The browser then talks to storage directly.

### task
Write `shareLink(blobs, container, name, minutes)`. `blobs` is a `BlobServiceClient` that is signed in with a managed identity, so there is no account key.

It returns the full address of the blob with a user delegation SAS that allows **only reading this blob** for the given number of minutes.

### hints
1. It takes two steps: ask the service client for a user delegation key for a period of time, then sign. Both steps take a start and an end.
2. The blob client has a method that builds the whole address from such a key. The permissions are an object of their own class, which can be read from a short text with one letter per permission.

## step tiers
title: Cheap storage has a price
kind: predict
minutes: 5
answer: 1

### concept
Each blob is in an **access tier**. The colder it is, the less you pay for keeping it and the more for touching it:

| Tier | For | Minimum | First byte |
|---|---|---|---|
| Hot | data in use | none | milliseconds |
| Cool | read about once a month | 30 days | milliseconds |
| Cold | read about once a quarter | 90 days | milliseconds |
| Archive | kept because the law says so | 180 days | **hours** |

- **Archive is offline.** To read it, you first **rehydrate** the blob to another tier. That takes up to 15 hours, or less with high priority and a higher price.
- Delete or move a blob before its minimum, and you pay for the missing days anyway.
- A **lifecycle rule** moves blobs by age: cool after 30 days, archive after 180, delete after seven years. The **smart tier** lets Azure decide between hot, cool and cold.
- Archive works only in accounts with LRS or GRS redundancy, not with the zone-redundant kinds. That surprises people late in a project.

### interview
I choose tiers by how often data is read and let lifecycle rules move it: hot at first, cool or cold later, archive for what we only keep for legal reasons. Archive isn't just slow, it is offline: a blob must be rehydrated first, which takes hours. I also check the minimum days, because deleting early is billed as if the blob had stayed.

### task
A lifecycle rule moved last year's contracts to **Archive**. A lawyer clicks a contract in your app, and the API calls `blob.downloadToBuffer()`.

What happens?

### choices
1. The download starts after some hours; the SDK waits for it
2. It fails at once with 409 BlobArchived
3. It works as always, but this read costs much more
4. The blob moves back to Hot by itself, and the second click works

### why
An archived blob can't be read at all, so the service refuses at once. Its properties and metadata are still there, so the app can see the tier in a listing or with `getProperties()`.

The app needs a way for this: start the rehydration with `setAccessTier('Hot')`, or copy the blob to a hot one, tell the lawyer that it takes until tomorrow, and send a message when it is ready (Event Grid has an event for that). If "tomorrow" is not acceptable, the Cold tier was the right choice.

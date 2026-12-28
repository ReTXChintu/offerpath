---
id: s3
title: S3 buckets and objects
order: 3
minutes: 16
interviewWeight: 3
topics: [aws, s3, object storage, metadata, cache-control]
---

## step buckets-and-objects
title: Buckets, keys and objects
kind: code
lang: javascript
check: script
minutes: 6

### concept
**S3** (Simple Storage Service) stores **objects** (files) in **buckets**. It is not a file system: there are no real folders.

- **Bucket**: a container. Its name is **globally unique** across all AWS accounts, lowercase, 3 to 63 characters. The bucket lives in one Region.
- **Key**: the full name of an object, like `users/42/avatar.png`. A "folder" is only a **prefix** of the key.
- **Object**: the bytes (up to 5 TB) plus metadata.
- **Strong read-after-write consistency**: after a PUT succeeds, the next GET or LIST sees it.
- **Durability** of 11 nines: S3 copies your data across at least three AZs.

```js
import { CreateBucketCommand, PutObjectCommand, GetObjectCommand,
  ListObjectsV2Command, DeleteObjectCommand } from '@aws-sdk/client-s3';

await s3.send(new CreateBucketCommand({ Bucket: 'my-bucket' }));
// Outside us-east-1 add: CreateBucketConfiguration: { LocationConstraint: 'ap-south-1' }

await s3.send(new PutObjectCommand({ Bucket, Key: 'a.txt', Body: 'hello', ContentType: 'text/plain' }));

const obj = await s3.send(new GetObjectCommand({ Bucket, Key: 'a.txt' }));
const text = await obj.Body.transformToString();   // Body is a stream in v3

const list = await s3.send(new ListObjectsV2Command({ Bucket, Prefix: 'notes/' }));
const keys = (list.Contents ?? []).map((o) => o.Key);   // at most 1000 per page

await s3.send(new DeleteObjectCommand({ Bucket, Key: 'a.txt' }));
```

- A missing key gives the error `NoSuchKey` (GetObject) or `NotFound` (HeadObject).
- A list returns at most 1000 keys per page; more pages come with `ContinuationToken`.

### interview
S3 is object storage: buckets with globally unique names, and objects addressed by key. Folders are only key prefixes, so I list with a Prefix and page with ContinuationToken. In SDK v3 the GetObject Body is a stream, so I call transformToString. S3 is strongly consistent and stores data across several AZs.

### task
1. Create the bucket `op-s3-notes`.
2. Put three text objects with `ContentType: 'text/plain'`: `hello.txt` = `Hello S3`, `notes/a.txt` = `A`, `notes/b.txt` = `B`.
3. Read `hello.txt` back and `console.log` its text.
4. Delete `hello.txt`.
5. List the keys under the prefix `notes/` and **return** them as an array.

### hints
1. One PutObjectCommand per file: a small object that maps each key to its text lets you do it in a loop. Read the text before you delete the file.
2. The GetObject Body has a method that turns the stream into a string. The ListObjectsV2 answer has a Contents list (it can be missing), and each entry has a Key.

## step metadata
title: Content-Type, metadata and caching
kind: code
lang: javascript
check: script
minutes: 5

### concept
Every object has **system metadata** and optional **user metadata**.

- `ContentType` tells the browser what the file is. Without it the object is `application/octet-stream`, and the browser **downloads** an image instead of showing it.
- `CacheControl`, like `public, max-age=31536000, immutable` for hashed static files; CloudFront and browsers respect it.
- `ContentDisposition`: `attachment; filename="invoice.pdf"` forces a download with a nice name.
- `Metadata`: your own key/value strings, sent as `x-amz-meta-*` headers. Keys come back **lowercase**. At most 2 KB, and **not searchable**: keep searchable data in a database.
- `HeadObjectCommand` reads only the metadata, no body: a cheap "does it exist, how big is it?".

```js
await s3.send(new PutObjectCommand({
  Bucket, Key: 'avatars/42.png', Body: buffer,
  ContentType: 'image/png',
  CacheControl: 'public, max-age=86400',
  Metadata: { userid: '42' },
}));
const h = await s3.send(new HeadObjectCommand({ Bucket, Key: 'avatars/42.png' }));
// h.ContentType, h.ContentLength, h.ETag, h.CacheControl, h.Metadata.userid
```

### interview
I always set ContentType on upload, otherwise browsers download files instead of showing them. For static files with hashed names I set a long Cache-Control. Custom metadata goes into x-amz-meta headers, but it is not queryable, so anything I need to search lives in my database next to the S3 key.

### task
The bucket `op-s3-assets` already exists. Upload a JSON config file:

1. Key `config/app.json`, body `JSON.stringify({ theme: 'dark', version: 3 })`, with `ContentType: 'application/json'`, `CacheControl: 'no-cache'` and the metadata `{ uploadedby: 'api', env: 'dev' }`.
2. Read it back with `HeadObjectCommand` and **return** `{ contentType, size, metadata }`.

### hints
1. The content type, the cache control and the metadata are all extra fields of the same PutObject input; the metadata is an object of strings.
2. HeadObject answers with ContentType, ContentLength and Metadata: map those three to the names the task asks for.

## step body-is-a-stream
title: What does GetObject give you?
kind: predict
minutes: 3
answer: 3

### concept
In SDK v2, `getObject().promise()` gave a `Buffer` in `Body`. In **v3**, `Body` is a **stream** (in Node, an `IncomingMessage` with extra helpers). That way a 2 GB video doesn't have to fit in memory: you can pipe it to a file or to an HTTP response.

To read it all at once, the SDK adds helpers to the stream: `transformToString()`, `transformToByteArray()` and `transformToWebStream()`. A stream can only be read **once**.

### interview
In SDK v3 the GetObject Body is a stream, not a buffer, so large files never have to fit in memory. For small objects I call transformToString or transformToByteArray; for big ones I pipe the stream to its destination with stream pipeline.

### task
```js
const obj = await s3.send(new GetObjectCommand({ Bucket: 'docs', Key: 'hello.txt' }));
const text = String(obj.Body);
console.log(text === 'Hello S3');
```

`hello.txt` holds `Hello S3`. What is logged?

### choices
1. true, because String() reads the body
2. Nothing: String() throws on a stream
3. true, but only for files under 1 MB
4. false, because String() of a stream object gives something like "[object Object]", not the file's text

### why
`obj.Body` is a stream object, and turning an object into a string does not read it. You get a useless text like `[object Object]`. Read the body with `await obj.Body.transformToString()`, or pipe it.

---
id: s3-uploads
title: S3 uploads, storage classes and static sites
order: 4
minutes: 14
interviewWeight: 3
topics: [aws, s3, pre-signed urls, file upload, multipart upload, cloudfront, lifecycle]
---

## step presigned-urls
title: Pre-signed URLs: upload from the browser
kind: code
lang: javascript
check: script
minutes: 7

### concept
A React app wants to upload a 50 MB video. If the bytes go **through your Node API**, the server holds them, uses memory and bandwidth, and may time out. And you must not give AWS keys to the browser.

The answer is a **pre-signed URL**. Your API (which has IAM permissions) **signs** a URL for one action on one key, valid for a short time. The browser uses it **directly against S3**.

```js
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

// 1) Browser → API: "I want to upload avatar.png (image/png)"
// 2) API checks the user, builds the key itself, then signs:
const url = await getSignedUrl(
  s3,
  new PutObjectCommand({ Bucket, Key: `uploads/${userId}/${randomUUID()}.png`, ContentType: 'image/png' }),
  { expiresIn: 300 },   // seconds
);
// 3) API → Browser: { url, key }
// 4) Browser → S3 directly:
await fetch(url, { method: 'PUT', body: file, headers: { 'Content-Type': 'image/png' } });
// 5) Browser → API: "done, key = …" → the API saves the key in the database
```

- The URL works only for that method, bucket and key, until it expires.
- It carries the **signer's** permissions: if the signing role can't `PutObject`, the URL fails too.
- At most 7 days; with a role's temporary credentials it also ends when that session ends.
- Downloads work the same way: pre-sign a `GetObjectCommand` to share a private file for a few minutes.
- To limit the size, use a **pre-signed POST** (`createPresignedPost` from `@aws-sdk/s3-presigned-post`) with a `content-length-range` condition.
- The bucket needs a **CORS** rule that allows PUT from your web origin.
- Never let the client choose the full key: build it on the server (user id + UUID).
- Since 2025 the SDK adds checksums to requests by default. For browser uploads create the S3 client with `requestChecksumCalculation: 'WHEN_REQUIRED'`, so the signed URL has no checksum the browser's body would not match. (The plugin's `s3` client already does.)

### interview
I don't stream uploads through my API. The API authenticates the user, builds the key on the server and returns a pre-signed PUT URL valid for a few minutes, and the browser uploads straight to S3. Then the client confirms, or an S3 event starts the processing. Private downloads use pre-signed GET URLs, so the bucket stays private and the browser never sees AWS credentials.

### task
The bucket `op-s3-uploads-files` exists and is private.

1. Make a pre-signed **PUT** URL for the key `uploads/user-7/report.txt` with `ContentType: 'text/plain'`, valid 300 seconds.
2. Upload the text `quarterly numbers` with `fetch(url, { method: 'PUT', … })`, like a browser would, with the same `Content-Type` header.
3. Make a pre-signed **GET** URL for the same key (60 seconds) and download it with `fetch`.
4. **Return** `{ uploadStatus, text }`.

### hints
1. getSignedUrl takes the s3 client, a command object and an options object with expiresIn in seconds, and gives back the URL as a string. The upload is a fetch with the PUT method, the text as the body and the content type header.
2. For the download, sign a GetObject command for the same bucket and key and fetch it with the default method. A fetch Response has a status number and an async text method.

## step multipart-and-static-sites
title: Multipart, storage classes, lifecycle and static sites
kind: read
minutes: 5

### concept
### Multipart upload
Big files go up in **parts** (5 MB to 5 GB each, up to 10,000 parts). Parts upload in parallel, and a failed part is retried alone. Recommended above about 100 MB, **required above 5 GB** (the single PUT limit).

```js
// Three API calls: CreateMultipartUpload → UploadPart (many) → CompleteMultipartUpload.
// The easy way, from a stream, with @aws-sdk/lib-storage:
import { Upload } from '@aws-sdk/lib-storage';
const upload = new Upload({
  client: s3,
  params: { Bucket, Key: 'videos/big.mp4', Body: fs.createReadStream('big.mp4'), ContentType: 'video/mp4' },
  queueSize: 4,                  // parts in parallel
  partSize: 10 * 1024 * 1024,    // 10 MB
});
upload.on('httpUploadProgress', (p) => console.log(p.loaded, '/', p.total));
await upload.done();
```

Unfinished multipart uploads still cost money: add a lifecycle rule "abort incomplete multipart uploads after 7 days". Browsers can do multipart too, with one pre-signed URL per part.

### Storage classes

| Class | Use for |
|---|---|
| S3 Standard | Hot data, read often |
| Intelligent-Tiering | Unknown access pattern; S3 moves objects between tiers for you |
| Standard-IA / One Zone-IA | Read rarely (say monthly) but needed fast. Cheaper storage, you pay per GB read. One Zone keeps one AZ only |
| Glacier Instant / Flexible / Deep Archive | Archives and backups. Very cheap. Flexible and Deep Archive need a **restore** first (minutes to 12+ hours) |

### Lifecycle rules

```json
{ "Rules": [{
  "ID": "logs",
  "Filter": { "Prefix": "logs/" },
  "Status": "Enabled",
  "Transitions": [
    { "Days": 30, "StorageClass": "STANDARD_IA" },
    { "Days": 90, "StorageClass": "GLACIER" }
  ],
  "Expiration": { "Days": 365 },
  "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 7 }
}]}
```

### Other features to name

- **Versioning** keeps old versions; a delete only adds a "delete marker".
- **Encryption** is on by default (SSE-S3). SSE-KMS when you need control of the key and an audit trail.
- **Block Public Access** is on by default. Keep buckets private; serve through CloudFront or pre-signed URLs.
- **Event notifications**: object created → Lambda, SQS, SNS or EventBridge.
- **Replication** to another Region for disaster recovery.

### A React app on S3 and CloudFront

```
Browser ──HTTPS──▶ CloudFront (CDN, TLS certificate from ACM, caching at the edge)
                        │  Origin Access Control (OAC): only CloudFront may read
                        ▼
                    S3 bucket (PRIVATE): index.html, assets/app.3f9c.js …
```

- Build the app (`vite build`) and upload `dist/` (`aws s3 sync`).
- The bucket stays private; CloudFront reads it through **OAC** (the bucket policy allows only that distribution).
- Hashed assets: `Cache-Control: max-age=31536000, immutable`. `index.html`: `no-cache`.
- After a deploy, **invalidate** `/index.html` in CloudFront.
- SPA routes: map 403 and 404 to `/index.html` with status 200 (custom error responses), or `/dashboard` fails on refresh.
- Custom domain: a Route 53 alias to CloudFront, with the ACM certificate in **us-east-1** (CloudFront needs it there).

### interview
Large files go up with multipart upload; in Node I use the Upload class from lib-storage. For cost I pick a storage class by access pattern and add lifecycle rules that move old data to IA or Glacier and expire it. For a React SPA I put the build in a private bucket behind CloudFront with Origin Access Control, a long cache for hashed assets, no-cache for index.html, an invalidation on deploy, and 403 and 404 mapped to index.html.

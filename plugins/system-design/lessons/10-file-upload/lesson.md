---
id: file-upload
title: "Classic: file uploads with pre-signed URLs"
order: 10
minutes: 16
interviewWeight: 2
topics: [system design, file upload, s3, pre-signed urls, multipart upload, cdn]
---

## concept
"Users upload photos and videos" appears in many designs: Instagram, YouTube, Google Drive, a learning platform. The key idea: **big files never pass through your API servers**. The API only decides **who** may upload **what** and **where**; the bytes go straight from the browser to object storage.

## step plan-parts
title: Plan a multipart upload
kind: code
lang: javascript
check: script
minutes: 6

### concept
A **pre-signed URL** is a URL to S3 (or Azure Blob, Wasabi, GCS) that your server signs with its credentials. It allows **one** action on **one** key until it **expires** (minutes). The browser uses it without ever seeing your keys.

Big files use **multipart upload**: the file is split into parts, each part is uploaded (in parallel, each with its own pre-signed URL), and a failed part is retried alone instead of the whole file. Then a "complete" call joins them. S3's rules:

- every part except the last is **at least 5 MiB** (5 × 1,024 × 1,024 bytes);
- at most **10,000 parts**, numbered from 1;
- so for a very big file the parts must be **bigger** than your preferred size.

### interview
For large uploads the API creates a multipart upload and returns pre-signed URLs, one per part. The browser uploads the parts directly to S3 in parallel and retries only the parts that fail, then the API completes the upload. Parts must be at least 5 MiB except the last and there can be at most 10,000, so the part size grows for very large files.

### task
Write `planParts(size, preferred = 8 * MiB)` (`MiB` is given). Return the parts as `{ partNumber, start, end }` (`end` is exclusive), covering bytes 0 to `size` with no gap or overlap:

- part size is `preferred`, but **at least 5 MiB**, and big enough that there are **at most 10,000 parts**;
- all parts have that size except the last, which can be smaller;
- `partNumber` starts at 1;
- a file of size 0 has no parts (`[]`).

### hints
1. First work out the part size: the largest of three numbers, the preferred size, the minimum, and the file size divided by the part limit rounded up.
2. Then loop from 0 to the file size in steps of the part size. The end of a part is the smaller of start plus the part size and the file size.
3. Count the part numbers from one, not zero.

## step upload-flow
title: The upload flow, in order
kind: code
lang: javascript
check: script
minutes: 4

### concept
After the bytes reach storage, the work is not done. A file is **pending** until it is checked:

- object storage sends an **event** (S3 event notification) when the object is created, onto a **queue**;
- a **worker** scans it for viruses (for example ClamAV), checks the real type and size, and makes thumbnails or video renditions;
- only then is the file marked **ready**, and it is served through a **CDN** (with signed CDN URLs if it is private).

### interview
The client asks our API for pre-signed URLs; the API checks the user, the size and the type, saves a pending file record and signs short-lived URLs. The client uploads straight to S3, then the storage event puts a job on a queue, and a worker scans for viruses and makes thumbnails before we mark the file ready and serve it through a CDN. The API never carries the bytes, so it stays small and fast.

### task
Put these steps in order in `flow.order` (the letters), and say in `flow.why` why the bytes don't go through the API:

- `a` The client asks the API to upload a 2 GB video.
- `b` The worker scans it for viruses and makes the renditions.
- `c` The API checks the user, the size and the type, saves a pending file record, and returns pre-signed part URLs.
- `d` The file is marked ready and served through the CDN.
- `e` The client uploads the parts straight to storage, then the API completes the multipart upload.
- `f` Storage sends an "object created" event onto a queue.

### hints
1. Nothing can be uploaded before the API has said yes; nothing is served before it is checked.
2. The event comes from storage once the object exists, and the worker picks the job from the queue.
3. For why: think about what happens to the API servers' memory, bandwidth and time if 2 GB videos pass through them.

## step presigned-safety
title: Keep pre-signed URLs safe
kind: predict
minutes: 2
answer: 3

### concept
A pre-signed URL is a key to your bucket, so it must be **narrow**: one object key chosen by the server, a short expiry, and limits on size and type where the storage supports them (an S3 pre-signed POST policy can set a content length range and a content type).

### interview
The server chooses the object key, usually a random id under the user's prefix, never a name from the client, and signs for a few minutes. I limit size and type where the storage allows it, check them again when the upload completes, and keep the file pending until the virus scan passes.

### task
What stops a user from using a pre-signed upload URL to overwrite someone else's file or upload a 50 GB file?

### choices
1. Nothing can: pre-signed URLs are always safe.
2. Making the bucket public, so the CDN can check uploads.
3. Letting the client choose the file name, so names are unique.
4. The server picks the object key (a new random id), signs for a few minutes, limits size and type in the policy where possible, and checks the object again after upload.

### why
The signature covers the exact key and the expiry, so if the server picks a fresh key the user can't touch another file, and a short expiry limits reuse. Size and type limits in the policy stop huge uploads early, and checking again after upload (plus the scan) catches anything that slipped through. Client-chosen names are how overwrites happen.

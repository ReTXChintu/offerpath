---
id: sort-a-snap
title: "Your project: Sort-A-Snap"
order: 12
minutes: 14
interviewWeight: 3
topics: [system design, project story, bullmq, mongodb, socket.io, s3]
---

## concept
"Tell me about the architecture of something you built" is often the first system design question, and the safest one: you know the answers. Use the same steps as for any design (requirements, numbers, boxes, trade-offs), but with **your real system**, and keep the facts exact. Sort-A-Snap is live with **about 100 users**. Say that plainly. When the interviewer asks about scale, answer with "**if it grew**, I would …": that shows design skill without claiming traffic you didn't have.

## step as-built
title: Sort-A-Snap as it is built
kind: read
minutes: 3

### concept
Sort-A-Snap matches the faces in uploaded photos. The parts, as built:

| Part | What it does |
|---|---|
| **Express API** (Node) | accounts, events, photo records; receives **chunked uploads** |
| **S3** | stores the photo files |
| **MongoDB** | the app's data (events, photos, results) as documents |
| **BullMQ** (on Redis) | the API adds a job and answers at once; **workers** take the jobs |
| **Python service** (FastAPI + **InsightFace**) | the face detection and matching, called by the workers |
| **Socket.IO** | pushes results to the browser **live**, as each photo is processed |

Why it is shaped this way:

- Face matching is **CPU-heavy**. Node runs JavaScript on one thread, so doing it in the API would block every other request. The API only queues work.
- InsightFace is a **Python** library, so the matching lives in its own service with its own scaling.
- The queue absorbs **bursts**: a whole event's photos arrive together, and workers drain them at their own pace, with retries.
- Socket.IO means the user sees results appear without refreshing or polling.

### interview
Sort-A-Snap is live with about a hundred users. The Express API takes chunked photo uploads to S3 and stores records in MongoDB, then only adds a BullMQ job. Workers call a separate Python FastAPI service with InsightFace for the face matching, and Socket.IO pushes each result to the browser as it's ready. Keeping the heavy work out of the Node API means uploads stay fast even when a whole event arrives at once.

## step if-it-grew
title: If it grew
kind: code
lang: javascript
check: script
minutes: 6

### concept
These numbers are **for practice**, not Sort-A-Snap's real traffic. In the interview, say so: "Today it has about 100 users. If it grew to … here is what I'd check."

The question that matters for this design is: **how many matching workers** do we need so the queue doesn't grow all day? Work it out from the busy hours, not the whole day: photos arrive while events happen.

Workers needed = photos per second × seconds per photo ÷ the safe load (0.7), rounded up. Each worker processes one photo at a time.

### interview
Today Sort-A-Snap has about a hundred users. If it grew, the number I'd watch is photos per second in the busy hours times the matching time per photo: that gives the workers needed, and I'd scale the workers and the face service on queue length, separately from the API.

### task
For practice only: suppose Sort-A-Snap grew to **500 events a day**, **1,000 photos per event**, **3 MB** per photo. Photos arrive during **8 busy hours** a day. Matching takes **0.6 seconds** per photo for one worker, and workers should run at **70%**.

Fill `growth`:

- `photosPerDay`;
- `storagePerDayTB` (1 TB = 1,000,000 MB);
- `photosPerSecondBusy`: photos per second during the 8 busy hours;
- `matchWorkers`: workers needed, a whole number, rounded up.

### hints
1. Photos per day is events times photos per event. Eight hours is 28,800 seconds.
2. One busy second brings about 17 photos, and each needs 0.6 seconds of a worker: that is the number of fully busy workers.
3. Divide that by 0.7 for headroom and round up to a whole worker.

## step separate-service
title: Why the matching is not in the API
kind: predict
minutes: 2
answer: 0

### concept
An interviewer may push back: "Why not just call InsightFace from the Express API?" The answer is about the event loop, the language, and scaling.

### interview
The matching is CPU-heavy, and Node's API runs JavaScript on one thread, so doing it inside a request would block every other user. The model is a Python library, so it lives in its own service, behind a queue that absorbs bursts and retries failures, and each part scales on its own.

### task
Which reason is the strongest for putting face matching behind a queue in a separate Python service?

### choices
1. Matching is CPU-heavy and would block Node's single JavaScript thread; InsightFace is a Python library; and the queue absorbs bursts and lets the API and the matching scale separately.
2. Python is always faster than Node.
3. MongoDB can't store face data from a Node process.
4. Socket.IO only works when the heavy work is in Python.

### why
The real reasons are the event loop (heavy work in the API blocks every request), the library's language, and independent scaling with a buffer for bursts. Python isn't "always faster"; the model's speed comes from native code either way. MongoDB and Socket.IO have nothing to do with it.

## step tell-it
title: Tell the Sort-A-Snap story
kind: explain
minutes: 3
prompt: "Walk me through the architecture of a system you built, and tell me what you would change if it had to handle much more traffic."
keyPoints: [Express API with MongoDB keeps events and photo records, photos go to S3 with chunked uploads, the API only adds a BullMQ job so requests stay fast, workers call a separate Python FastAPI service with InsightFace for the face matching, Socket.IO pushes results to the browser live, it has about 100 users today so growth is framed as what I would change, scale the workers and the face service separately based on queue length]

### concept
Two minutes, in this order: what it does and for whom (honestly: about 100 users), the parts and why each exists, one trade-off, then "if it grew". Don't invent numbers; use "if it grew to …" for anything bigger than today.

### interview
Sort-A-Snap matches faces in photos. It's live with about a hundred users. The API stays light: chunked uploads to S3, records in MongoDB, and BullMQ jobs. Workers call a Python service with InsightFace, and Socket.IO streams results. If it grew, I'd scale the workers and the face service on queue length and keep the API as it is.

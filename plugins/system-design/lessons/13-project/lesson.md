---
id: project
title: "Mini project: an AI learning platform, end to end"
order: 13
minutes: 24
interviewWeight: 3
topics: [system design, project story, ports and adapters, bullmq, postgresql, sso]
project: true
---

## concept
The closing project is a full design round on a system close to one you led: the **AI-LMS** you built for Adani Renewables, used inside their company network by 500–1,000 employees. As built, it has a React + TypeScript front end, a Node/Express API in **ports and adapters** style, **PostgreSQL**, **BullMQ** for background video jobs, **Microsoft Entra SSO**, an **AI agent on each video** (through another team's AI service, by its API), **runtime-configurable encrypted settings** (storage providers such as S3, Wasabi or Azure Blob can be switched from the admin panel) and Docker + Traefik.

The question: **"Design a learning platform where employees watch training videos and can ask an AI assistant about each video."** You go through the same steps as every lesson: numbers, two key parts in code, then the whole design out loud. Wherever a number is bigger than what you really ran, it is framed as "if it grew".

## step lms-numbers
title: The numbers, if it grew
kind: code
lang: javascript
check: script
minutes: 6

### concept
Video changes the numbers: a request is tiny, but a **video stream is heavy**. So for an LMS the questions are concurrent viewers and bandwidth, not requests per second.

- Average concurrent viewers = video minutes watched per day ÷ the minutes in the busy period.
- Bandwidth = concurrent viewers × the bitrate (2 Mbps for a 720p stream is a fair guess).
- When bandwidth is in the gigabits, videos are served from **object storage through a CDN** (or a cache on the company network), never through the API.

### interview
For a video platform I estimate concurrent viewers and bandwidth, not just requests: minutes watched per day over the busy hours gives concurrent viewers, times the bitrate gives bandwidth. At a gigabit or more the video must come from object storage through a CDN, and the API only handles small requests like progress and questions.

### task
The real platform serves 500–1,000 employees. **For practice**, suppose it grew to **20,000 learners**: **30%** of them are active each day, each watches **2 videos** of **10 minutes**, and almost all watching happens in **4 busy hours**. A stream is **2 Mbps**.

Fill `lms`:

- `dailyActive`: learners active per day;
- `minutesPerDay`: video minutes watched per day;
- `concurrentViewers`: average viewers at the same moment during the busy hours;
- `bandwidthMbps`: total streaming bandwidth then, in Mbps.

### hints
1. Active learners are a share of all learners. Each watches two ten-minute videos.
2. Four busy hours are 240 minutes. Spread the day's minutes over them to get how many people watch at the same moment.
3. Bandwidth is the concurrent viewers times the bitrate of one stream.

## step storage-port
title: A storage port you can switch at runtime
kind: code
lang: javascript
check: script
minutes: 7

### concept
**Ports and adapters** (hexagonal architecture): the business logic talks to a **port**, an interface it owns ("save a file, give me a URL"). Each provider (S3, Wasabi, Azure Blob, a local disk in tests) is an **adapter** that implements the port. The core never imports a provider's SDK.

With **runtime-configurable settings**, the active provider is read from settings (stored encrypted, changed in the admin panel) **when it is needed**, not once at startup, so switching needs no deploy.

One trap: files already uploaded stay where they are. So every stored file **remembers its provider**, and reading a file uses the adapter it was saved with, not today's setting.

### interview
In the AI-LMS I used ports and adapters: the business logic depends on a storage port, and S3, Wasabi or Azure Blob are adapters, so the provider can be switched from the admin panel through encrypted runtime settings without a deploy. In a design round I'd add that each file record should keep the provider it was saved with, so old files keep working after a switch. The port also makes the core easy to test with an in-memory adapter.

### task
Write `createStorage({ adapters, getSettings })`:

- `adapters` maps a provider name to an adapter `{ put(key, bytes), url(key) }` (`put` returns a promise);
- `getSettings()` returns the current settings, for example `{ storageProvider: 's3' }`; it can change at any time.

Return `{ save(key, bytes), urlFor(file) }`:

- `save` stores the bytes with the provider named in the settings **at the moment of the call**, and resolves to a file reference `{ provider, key }`;
- `urlFor(file)` returns the URL from the adapter of **the file's own provider**;
- an unknown provider (in the settings or in a file) throws an `Error` whose message names it.

### hints
1. Read the settings inside save, not when the storage is created, so a change in the admin panel takes effect at once.
2. Put the provider's name into the reference that save returns.
3. For urlFor, pick the adapter by the name in the file reference. A small helper that finds an adapter or throws with the name keeps both functions short.

## step video-pipeline
title: A video pipeline that resumes
kind: code
lang: javascript
check: script
minutes: 7

### concept
After an upload, background jobs (BullMQ in the AI-LMS) prepare the video. In a design like this the work is a **pipeline** of stages, for example: make streaming renditions, then prepare what the AI assistant needs, then mark the video ready. Stages can be slow, and they fail: a worker restarts, the AI service times out.

Make the pipeline **resumable**: store which stages are **done** for each video (a row per video in PostgreSQL), run only the missing ones, in order, and mark each stage done right after it succeeds. When a stage fails, stop there; the job's retry continues from that stage and never redoes the finished ones. Each stage must itself be safe to repeat (it overwrites its own output), because a crash can come after the work but before "done" is saved.

### interview
I'd run video processing as background jobs that go through stages and save the progress per video, so a retry resumes from the stage that failed instead of starting over. Each stage writes its own output and is safe to run again, because a crash can happen after the work but before the stage is marked done. An external call like the AI service gets retries with backoff, and a video that keeps failing is flagged for an admin.

### task
Write `async function runPipeline(videoId, stages, progress)`:

- `stages` is an array of `{ name, run(videoId) }` (`run` returns a promise and may reject), in order;
- `progress` is a store: `await progress.done(videoId)` gives the names of the stages already done (an array), and `await progress.mark(videoId, name)` saves one more;
- run every stage that is not done yet, in order, and mark each right after it succeeds;
- if a stage fails, don't run the stages after it, and resolve to `{ ok: false, failedAt: name, ran }`; when everything is done, resolve to `{ ok: true, ran }`. `ran` is the names of the stages this call ran successfully.

### hints
1. Load the done list once at the start, and loop over the stages in order, skipping those already in it.
2. Await each stage's run inside a try block; after it succeeds, mark it and remember its name.
3. In the catch block, return the failure result at once, so later stages don't run and the failed one is not marked.

## step design-it
title: Design it out loud
kind: explain
minutes: 5
prompt: "Design a learning platform where employees watch training videos and can ask an AI assistant about each video. Walk me through it as you would in a 45-minute round."
keyPoints: [clarify the requirements such as SSO login and video watching and progress and an AI assistant per video and admin settings, size it by concurrent viewers and bandwidth and say what is real and what is if it grew, a React front end and a stateless Node API behind a load balancer such as Traefik with PostgreSQL for users and courses and progress, videos go to object storage and are streamed from storage or a CDN rather than through the API, background jobs on a queue like BullMQ process videos in resumable stages with retries, the AI assistant calls an external AI service through its own adapter with timeouts and retries, ports and adapters with encrypted runtime settings let storage providers be switched without a deploy, single sign-on with Microsoft Entra ID and trade-offs and next steps at the end]

### concept
Use the 45-minute plan from lesson 1 on this system:

1. **Requirements**: SSO login, watch videos and track progress, ask the AI about a video, admins manage courses and settings. Non-functional: inside the company network, private videos, it must not slow down when many people watch at once.
2. **Numbers**: the real scale (500–1,000 employees), then "if it grew" (the numbers from step 1).
3. **API and data**: users, courses, videos, progress, questions in PostgreSQL.
4. **High-level design**: React app → Traefik → stateless Express API (ports and adapters) → PostgreSQL; videos in object storage; BullMQ workers for video jobs; the AI assistant through an adapter to the other team's AI service; Entra SSO.
5. **Deep dive**: the resumable video pipeline, the storage port, and what happens when the AI service is slow (timeouts, retries, a clear message to the learner).
6. **Wrap up**: what you'd monitor (queue length, failed jobs, AI latency) and what you'd build next.

Say what you built and what you would add, and keep the two apart.

### interview
I'd clarify the features first: SSO, videos with progress, an AI assistant per video, and admin settings. Then I'd size it by concurrent viewers and bandwidth, so videos come from object storage, not the API. The API is a stateless Express service in ports and adapters style with PostgreSQL, BullMQ workers process videos in resumable stages, the assistant calls the AI service through an adapter with timeouts, and storage providers switch through encrypted runtime settings.

---
id: estimates
title: Back-of-the-envelope estimates
order: 2
minutes: 15
interviewWeight: 3
topics: [system design, estimation, capacity planning, qps]
---

## concept
Estimates tell you **which parts will break**. 50 writes a second fits on one database; 50,000 does not. You don't need exact numbers: round hard, say your assumptions out loud, and keep one significant digit.

## step daily-to-qps
title: From daily users to requests per second
kind: code
lang: javascript
check: script
minutes: 6

### concept
Numbers to remember:

- A day has **86,400 seconds**. Round it to **100,000** (10⁵) for quick math, then say "a bit more".
- **1 million requests a day ≈ 12 per second.** 100 million a day ≈ 1,200 per second.
- **Peak** traffic is usually 2–5 times the average. Design for the peak.
- Sizes: 1 KB = 1,000 bytes, 1 MB = 1,000 KB, 1 GB = 1,000 MB, 1 TB = 1,000 GB (decimal is fine in interviews).
- Latency, roughly: memory 100 ns, SSD read 0.1 ms, a round trip in one data centre 0.5 ms, across a continent 50–150 ms.

The recipe:

1. requests per day = daily active users × actions per user per day
2. per second = per day ÷ 86,400
3. peak = per second × peak factor
4. storage per day = new items per day × size of one item; per year × 365
5. read/write ratio = reads ÷ writes (above 10 means read-heavy: cache it)

### interview
I estimate from daily active users: requests per day divided by about a hundred thousand seconds gives the average per second, and I multiply by a peak factor of two to five. For storage I multiply new items per day by their size and by 365. These numbers tell me whether one database is enough or I need caching, replicas or sharding.

### task
A photo-sharing app has these numbers:

- 10 million daily active users;
- each user uploads **1 photo** a day and views **100 photos** a day;
- a photo is **300 KB**;
- peak traffic is **3 times** the average.

Fill in `estimate` (plain numbers; within about 15% is fine):

- `writesPerSecond`: photo uploads per second, on average;
- `readsPerSecond`: photo views per second, on average;
- `peakReadsPerSecond`;
- `readWriteRatio`: reads per write;
- `storagePerYearTB`: new photo storage per year, in TB;
- `readBandwidthGBps`: data sent for views per second on average, in GB.

You may write the maths as expressions (`10_000_000 * 100 / 86_400`); the starter has a few slips.

### hints
1. Start with the day: how many uploads and how many views happen in one day? Then turn each daily number into a per-second number.
2. A day is 86,400 seconds, not 3,600. Storage per year is uploads per day times the size, times 365; 1 TB is a billion KB.
3. Bandwidth is views per second times the size of one photo; convert KB to GB by dividing by a million.

## step envelope
title: An estimate you can reuse
kind: code
lang: javascript
check: script
minutes: 5

### concept
In the interview you repeat the same maths for every feature. Write it once as a function, so the steps are clear:

- per second from per day;
- the peak;
- bytes per day and per year;
- **servers needed** at the peak. Never plan a server at 100%: leave **headroom** (plan for about 70% use), so a spike or a dead server doesn't take you down. Always round **up**: 2.1 servers means 3.

### interview
For capacity I take the peak requests per second, divide by what one server handles at a safe load of about seventy percent, and round up, then add one more so we survive losing a server. The same maths works for database connections, workers or cache memory.

### task
Write two functions:

1. `envelope({ dailyUsers, actionsPerUser, bytesPerAction, peakFactor })` returns `{ perSecond, peakPerSecond, bytesPerDay, bytesPerYear }`. A day is 86,400 seconds and a year 365 days. Don't round these numbers.
2. `serversNeeded(peakPerSecond, perServer, headroom = 0.7)` returns how many servers you need when each one handles `perServer` requests a second but should only run at `headroom` of that. Round up, and return at least 1.

### hints
1. Write down the day first: actions per day is users times actions per user. Every other number comes from that one.
2. Usable capacity of one server is its maximum times the headroom. Divide the peak by it and round up with the Math function that never rounds down.
3. Check the edge case: a tiny peak still needs one server.

## step read-heavy
title: What to fix first in a read-heavy system
kind: predict
minutes: 2
answer: 1

### concept
The **read/write ratio** points at the first fix. In most social and content apps people read far more than they write: 100 to 1 is normal.

### interview
When reads are a hundred times the writes, I first take load off the primary database for reads, with a cache for hot data and read replicas, and a CDN for static files. Sharding the writes comes much later, when the write volume itself is too much for one primary.

### task
Your photo app does 12,000 reads and 120 writes per second, and the database is at 90% CPU. What helps the most, first?

### choices
1. Shard the database by user id, so writes spread over many servers.
2. Put a cache in front of the database for hot data, add read replicas, and serve photos from a CDN.
3. Move from SQL to a NoSQL database, because NoSQL is faster.
4. Put a queue in front of every write.

### why
Almost all the load is reads, so serve reads from somewhere cheaper: a cache (memory, sub-millisecond), replicas (more copies to read from) and a CDN for the photo files. 120 writes a second is easy for one primary, so sharding adds a lot of complexity for little gain. NoSQL is not automatically faster, and a write queue doesn't touch the read load.

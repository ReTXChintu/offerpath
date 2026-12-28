---
id: url-shortener
title: "Classic: a URL shortener"
order: 6
minutes: 16
interviewWeight: 3
topics: [system design, url shortener, base62, hashing, caching]
---

## concept
The URL shortener is the most common warm-up design question. It looks small, but it touches ids, encoding, a very read-heavy workload, caching and redirects.

The design in one breath: `POST /links` stores `code → long URL` in a database; `GET /:code` looks the code up (cache first) and redirects. Reads are 100 times the writes, so the cache does most of the work.

## step base62
title: Short codes with base62
kind: code
lang: javascript
check: script
minutes: 6

### concept
Where does the short code come from? Three common answers:

1. **A counter + base62.** Each new link gets the next number (1, 2, 3 …), written in base 62 (`0-9`, `a-z`, `A-Z`). No collisions, and 7 characters cover 62⁷ ≈ 3.5 trillion links. One counter is a bottleneck and a single point of failure, so each app server takes a **range** of ids (for example 1,000 at a time from Redis `INCRBY` or a small "ticket" table). Sequential codes are guessable; if that matters, scramble the number first.
2. **Hash the long URL** (MD5, SHA-256) and keep the first 7 characters. The same URL gets the same code, but two URLs can collide, so you check and retry.
3. **Random 7 characters**, then check the database; retry on the rare collision.

Base 62 works like base 10: divide by 62 again and again, and each remainder is one digit, from the **last** digit to the first.

### interview
I give each link a unique number from a counter, handed out to app servers in ranges so the counter isn't a bottleneck, and encode it in base 62, so seven characters cover about three and a half trillion links with no collisions. If codes must not be guessable, I scramble the number or use random codes with a uniqueness check.

### task
With the alphabet `0-9a-zA-Z` (given), write:

- `encode(n)`: a non-negative whole number to its base62 string. `encode(0)` is `'0'`, `encode(61)` is `'Z'`, `encode(62)` is `'10'`.
- `decode(code)`: the string back to the number.

`decode(encode(n))` must give `n` back, also for numbers in the trillions. The starter uses base 36, which has no capital letters.

### hints
1. Look at the remainder of n divided by 62: it picks the last character. Then divide n by 62 (whole number) and repeat until it is zero.
2. You build the code from the end, so put each new character in front. Zero is a special case: the loop never runs.
3. To decode, go left to right: multiply the total by 62 and add the position of each character in the alphabet.

## step sizing
title: Size the shortener
kind: code
lang: javascript
check: script
minutes: 5

### concept
Do the numbers before the boxes: they tell you that one database is enough for writes, that the cache matters for reads, and how long the code must be.

A month is about **2.6 million seconds** (30 × 86,400). A code of length L in base 62 gives **62^L** different codes: 62⁶ ≈ 57 billion, 62⁷ ≈ 3.5 trillion.

### interview
At a hundred million new links a month, writes are only about forty a second, but reads at a hundred to one are about four thousand a second, so I put a cache in front of the database. Over five years that's six billion links, which fits in six base62 characters; I'd still use seven for headroom.

### task
The numbers: **100 million** new links per month, kept for **5 years**, **100 reads per write**, about **500 bytes** per stored link. Fill `sizing`:

- `writesPerSecond` (average; use 30-day months);
- `readsPerSecond`;
- `linksIn5Years`;
- `codeLength`: the shortest base62 code length that can give every one of those links its own code;
- `storageTB`: storage for 5 years of links, in TB.

### hints
1. A month of 30 days has 2,592,000 seconds. Reads are writes times the read/write ratio.
2. Five years is 60 months. For the code length, try 5, 6 and 7: which is the first power of 62 that is at least the number of links?
3. Storage is the number of links times 500 bytes; one TB is a million million bytes.

## step redirect-code
title: 301 or 302?
kind: predict
minutes: 2
answer: 1

### concept
Both status codes redirect, but caching differs:

- **301 Moved Permanently**: browsers (and proxies) may cache it. The next click on the same short link can go straight to the long URL **without asking your server**.
- **302 Found** (or **307**): temporary. The browser asks your server every time.

### interview
If the product needs click analytics or the ability to change or expire a link, I redirect with 302, so every click reaches our servers. If the goal is only to save server load and links never change, 301 lets browsers cache the redirect. Either way the lookup itself is cached in Redis.

### task
The marketing team needs a **click count** for every link, and links can **expire**. Which redirect status should `GET /:code` send?

### choices
1. 301, because it is faster for users and cheaper for us.
2. 302, so every click reaches our server, where we count it and can check expiry.
3. 200 with the long URL in the body, and the page redirects with JavaScript.
4. 404 for expired links and 301 for the rest.

### why
With 301 the browser remembers the target, so repeat clicks never reach the server: they are not counted, and an expired link keeps working for that user. 302 sends every click through you. A JavaScript redirect is slower and breaks clients without JavaScript.

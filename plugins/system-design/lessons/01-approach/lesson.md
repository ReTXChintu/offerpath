---
id: approach
title: The 45-minute approach
order: 1
minutes: 12
interviewWeight: 3
topics: [system design, requirements, interview approach]
---

## concept
A system design interview is not a quiz with one right answer. The interviewer watches **how you think**: do you ask before you build, do you know your numbers, can you name a trade-off and choose? This lesson gives you a fixed plan for the 45 minutes, so you never freeze at an empty whiteboard.

## step the-45-minutes
title: A plan for 45 minutes
kind: read
minutes: 4

### concept
Use the same order every time. Say each step out loud as you start it, so the interviewer can follow.

| Minutes | Step | What you produce |
|---|---|---|
| 0–5 | **Clarify requirements** | 3–5 functional features in scope, the non-functional goals (scale, latency, availability, consistency), what is out of scope |
| 5–10 | **Estimate** | requests per second (reads and writes), storage per year, bandwidth, the read/write ratio |
| 10–15 | **API and data model** | the main endpoints; the main tables or collections and their keys |
| 15–25 | **High-level design** | boxes and arrows: client, load balancer, app servers, database, cache, queue, object storage. First make it work, then make it big |
| 25–40 | **Deep dive** | the hardest part (the interviewer often picks it): scaling the database, the feed, the ordering of messages… Name each trade-off |
| 40–45 | **Wrap up** | bottlenecks left, what you would monitor, what you would build next |

**Functional** requirements are what the system **does** ("a user can send a message"). **Non-functional** requirements are how **well** it does it: latency, availability, durability, consistency, scale, security, cost.

Three habits that score well:

- **Ask, then write it down.** "Is this read-heavy? How many users? Do we need edits?" Write the answers in a corner of the board.
- **Start simple.** One server and one database that works beats a diagram of twenty boxes. Then grow it where the numbers say it breaks.
- **Every choice has a cost.** "A cache makes reads fast, but the data can be a few seconds old. For a feed that's fine; for a bank balance it's not."

### interview
I start by clarifying the functional and non-functional requirements and agreeing on what is out of scope. Then I do quick estimates for traffic and storage, define the API and data model, and draw a simple design that works. After that I scale the parts the numbers say will break, and I explain the trade-off of every choice.

## step requirements
title: Functional or non-functional?
kind: code
lang: javascript
check: script
minutes: 4

### concept
The first five minutes decide the rest. If you skip them you design the wrong system. Sort what you hear into two lists:

- **Functional**: a feature a user can see or do. "Create a short link." "See the click count."
- **Non-functional**: a quality the whole system must have. "Redirects in under 50 ms." "99.9% uptime." "No data lost if a server dies." "Handles 10x traffic on launch day."

Non-functional requirements drive the design. "Under 50 ms" means a cache. "No data lost" means replication. "10x spikes" means autoscaling and maybe a queue.

### interview
I split requirements into functional ones, the features, and non-functional ones like latency, availability, durability and scale. The non-functional ones drive most of the design, so I ask about them early and write them down, for example a p99 latency goal or an uptime target.

### task
The interviewer says: "Design a URL shortener for a marketing team." Together you agree on these statements:

- `a` Users paste a long URL and get a short link.
- `b` Opening a short link redirects to the long URL.
- `c` A redirect takes under 50 ms for 99% of requests.
- `d` A link can have an expiry date.
- `e` The service is up 99.9% of the time.
- `f` No link is lost if one server dies.
- `g` Users see how many times each link was clicked.
- `h` It handles 10 times the normal traffic on a big campaign day.

Fill `requirements.functional` and `requirements.nonFunctional` with the letters. Every letter goes in exactly one list. The starter has mistakes.

### hints
1. Ask of each line: is it a feature a user can use, or a quality like speed, uptime, safety or scale?
2. Expiry and click counts are features. Latency, uptime, durability and traffic spikes are qualities, so there are four of each.

## step first-move
title: The first thing you do
kind: predict
minutes: 2
answer: 1

### concept
When the interviewer says "Design Instagram", the question is huge on purpose. Nobody can design all of Instagram in 45 minutes. They want to see you **narrow it down**.

### interview
Before drawing anything I narrow the problem down: which features are in scope, how many users, how read-heavy it is, and what matters most, such as latency or consistency. Then I design for those answers instead of guessing.

### task
The interviewer says: "Design Instagram." What is the best first move?

### choices
1. Draw a load balancer, app servers and a database, then add features.
2. Ask which features are in scope, how many users there are, and whether it is read-heavy.
3. Choose between SQL and NoSQL, because the database is the hardest part.
4. Start the database schema for users, posts and likes.

### why
Every later choice depends on the answers: the scale decides whether you need sharding, read-heavy traffic decides caching and fan-out, and the features in scope decide the data model. Asking first is not slow; it is what the interviewer is checking.

## step say-the-plan
title: Explain your approach
kind: explain
minutes: 3
prompt: An interviewer asks: "How do you approach a system design question in 45 minutes?" Answer as you would in the interview.
keyPoints: [clarify functional and non-functional requirements first, estimate traffic and storage with rough numbers, define the API and the data model, draw a simple design that works and then scale it, deep dive into the hardest part and name the trade-offs, keep an eye on the time and summarise bottlenecks at the end]

### concept
Say the plan in about a minute. Name the steps in order and add one example of a trade-off. Use "I" and short sentences.

### interview
I clarify the requirements, estimate the scale, define the API and the data model, draw a simple design, then scale and deep dive into the hardest part, naming trade-offs as I go. I leave the last few minutes to summarise bottlenecks and next steps.

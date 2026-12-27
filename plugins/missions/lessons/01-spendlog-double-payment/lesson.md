---
id: spendlog-double-payment
title: The payment that came twice
order: 1
group: SpendLog
minutes: 12
interviewWeight: 2
topics: [problem solving, hash maps, sets]
---

## step mission
title: The payment that came twice
kind: code
lang: javascript
check: tests
medals: true
minutes: 12

### concept
**Hash maps and sets.** A `Set` or `Map` answers "is it in here?" in about the same time whether it holds ten things or a million.

Comparing every email with every SMS is 30,000 × 30,000 = 900 million checks. Noting the SMS down first is 30,000 + 30,000. That trade, a little memory for a lot of time, is the most useful one in interviews.

### interview
Listen for "have we seen this before", "find the pair" or "count how many". They nearly always want a hash map.

### task
You paid ₹450 for dinner. The bank sent an SMS, then an email. SpendLog counted both, and now says you spent ₹900.

Write `findRepeats(sms, emails)`. Return the `id` of every email whose `ref` and `amount` already came by SMS, in the order the emails arrived.

### hints
1. For each email you ask the same question: "have I seen this before?" How long does each answer take?
2. Walk through the SMS once and note each one down somewhere you can look up instantly.
3. Put `ref + "|" + amount` of every SMS in a `Set`, then filter the emails with `set.has(...)`.

### why
The idea behind it: **hash maps and sets**.

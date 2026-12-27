---
id: spendlog-settle-up
title: Who owes whom?
order: 10
group: SpendLog
minutes: 15
interviewWeight: 2
topics: [problem solving, greedy]
---

## step mission
title: Who owes whom?
kind: code
lang: javascript
check: tests
medals: true
minutes: 15

### concept
**Greedy with balances.** Reduce the story to one number per person first. Two hundred expenses become five balances, and the rest is easy.

Then be greedy: every transfer finishes at least one person. The last one settles two at once, so you never need more than people minus one.

### interview
Greedy is right when one step never spoils the next. Say **why** it doesn’t: here, each transfer takes one person out for good.

### task
Back from Goa. Asha paid for the hotel, Ravi for the food, and nobody wants to do the maths, or to make nine small transfers.

Write `settle(expenses)`. Each is `{ by, amount, among }`: who paid, how much, and the names who share it equally. Return payments `{ from, to, amount }` that make everyone even. Any correct set of payments wins bronze. All shares are whole numbers.

### hints
1. Does it matter **which** dinner the money was for, or only how much each person is up or down in the end?
2. One number per person: paid minus share. The numbers always add up to zero.
3. Take someone who is down and someone who is up, transfer the smaller of the two amounts, and one of them is finished. Repeat.

### why
The idea behind it: **greedy with balances**.

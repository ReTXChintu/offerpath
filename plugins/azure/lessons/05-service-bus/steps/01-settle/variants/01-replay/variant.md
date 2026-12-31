The bug that filled the dead-letter queue of `payments` is fixed, and now the messages should be tried again. Write `replay(client, isWorthIt)`:

- read all messages from the dead-letter queue of `payments` (they are given out in batches; stop when none has come for 1 second);
- if `isWorthIt(message)` is `true`, send its body to `payments` again, with the same `messageId`, and only then remove it from the dead-letter queue;
- all others stay in the dead-letter queue. Each message is looked at **once**;
- return how many were sent again.

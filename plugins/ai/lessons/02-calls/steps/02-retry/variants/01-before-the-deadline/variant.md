The user waits at most `deadlineMs`. Write `chatBefore(llm, request, { deadlineMs, waitMs })`:

- try until an answer comes or the time is over. There is no fixed number of attempts;
- an attempt may take only the time that is **left**. Cancel it with a signal then;
- try again after a **429**, a status of **500 or more**, or no answer. Any other error rejects at once;
- between two attempts wait `retryAfterMs` if the error has it, else `waitMs`;
- if that wait would end at or after the deadline, don't wait: reject right away with the last error. When the time runs out during an attempt, reject with that attempt's error.

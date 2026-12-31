A partner's API answers **429** with the header `retry-after`: the number of seconds to wait. Write `withRetryAfter(call, { attempts, maxWaitMs })`:

- try at most `attempts` times in total and resolve with the first success;
- retry only an error with the status **429**. Any other error rejects at once;
- wait as long as the error's `headers['retry-after']` says (seconds, as text). If the header is missing, wait 1 second;
- if the service asks for a longer wait than `maxWaitMs`, don't wait: reject with that error. After the last attempt, reject with the last error.

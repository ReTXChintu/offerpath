Write `ndjson()`. It returns a Transform with `readableObjectMode: true` that reads **NDJSON** text (one JSON object per line) and pushes **one parsed object per line**:

- an object cut between two chunks must come out whole;
- the last line is parsed even without a final `\n`;
- empty lines are skipped;
- a line that is not valid JSON fails the stream with an `Error` whose message is **`Bad JSON on line N`** (N counts from 1).

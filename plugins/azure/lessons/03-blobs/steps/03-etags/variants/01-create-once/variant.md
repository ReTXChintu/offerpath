Several instances start at the same moment, and only **one** of them should run the nightly report. The first to create a blob wins. Write `claimJob(blob, owner)`. `blob` is a `BlockBlobClient`.

- If the blob doesn't exist, write `{ "owner": "<owner>" }` as JSON to it and return `true`.
- If it exists, change nothing and return `false`, also when both tried at the same moment.
- Any other error passes through.

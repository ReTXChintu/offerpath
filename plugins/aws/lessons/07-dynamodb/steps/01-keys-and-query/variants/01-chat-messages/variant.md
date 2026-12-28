A chat app keeps messages in DynamoDB.

1. Create the table `op-dynamodb-messages`: partition key `chatId` (string), sort key `sentAt` (string), on-demand.
2. Put every message of the starter's `messages` array.
3. **Query** (not Scan) the messages of chat `c-1` sent in **December 2026** (their `sentAt` starts with `2026-12`), oldest first, and return their `text`s.

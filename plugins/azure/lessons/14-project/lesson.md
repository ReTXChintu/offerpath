---
id: project
title: "Project: a file-processing service"
order: 14
minutes: 38
interviewWeight: 3
topics: [azure functions, idempotency, queue trigger, managed identity, bicep]
project: true
---

## concept
You build a small service in three steps:

```
POST /api/files ──▶ blob uploads/<id>.txt ──▶ message in jobs ──▶ function "process" ──▶ row in the table results
```

It uses what you have practised: the real SDK with a managed identity, a queue trigger, conditional writes, and at the end a Bicep file for all of it. The clients are ready in `./azure.mjs`, a file you can read next to yours.

When you talk about it in an interview, call it what it is: an exercise that ran against Azurite and a model of the Functions host on your computer. The decisions in it are real, and they are what you should talk about.

## step upload
title: Take the file, answer at once
kind: code
lang: javascript
check: script
minutes: 11

### concept
The API doesn't process the file. It stores it, leaves a note in the queue, and answers **202 Accepted**: "I have it, look here later". So the answer is fast, whatever the file needs, and a burst of uploads becomes a longer queue and not a broken API.

Two writes, a blob and a message, and no transaction around them. So the **order** matters:

- **Blob first**: if the process dies before the message, there is a file that nobody processes. The client got no answer and sends the file again. Nothing is lost.
- **Message first**: the function may look for a file that isn't there.

And the second upload must do no harm. Take the **id from the content**, a hash. The same file then has the same id and lands on the same blob. Whether the client tries once or five times, there is one file.

The queue trigger expects **Base64**; that is the default of the Functions host. A message in plain text never reaches the function.

### interview
The upload endpoint only stores the file and enqueues a job, then returns 202 with a status URL, so load spikes end up in the queue. I write the blob before the message, because the other order can leave a job without a file. The id is a hash of the content, which makes a retried upload hit the same blob. If either write fails, the client gets an error and may safely try again.

### task
Register a function for `POST /api/files?name=<file name>` with a function key. The body is the text file itself.

- The **id** is the first **16** characters of the SHA-256 hash of the body, in hex.
- Store the body, byte for byte, as the blob `<id>.txt` in `uploads`.
- Then send the JSON message `{ "id": "…", "name": "…" }` in Base64 to `jobs`.
- Answer **202** with `{ id, status: '/api/files/<id>' }`.
- Without a `name`, or with an empty body, answer **400** with `{ error: '…' }` and store nothing.
- When Azure refuses one of the writes, don't answer 202.

### hints
1. Take the body as bytes, not as text. Then the hash and the blob are right for every file.
2. The container and the queue exist already, and the identity has no right to create them. So don't try to.
3. For Base64, make a Buffer from the JSON text; its toString takes the name of an encoding. For the last point, the best thing you can do about an unexpected error is nothing.

## step process
title: Exactly one result, however often it runs
kind: code
lang: javascript
check: script
minutes: 15

### concept
The function `process` gets the message, counts the words and stores the result. The queue delivers **at least once**: after a crash, after a timeout, and because the client uploaded the file twice. So the same message will come again, now and then twice at the same moment.

For the result alone that would be easy: write the same row again. But this service also keeps **totals**: files and words so far. Adding up is not idempotent. A second delivery would count the file again.

The solution is the one from the inbox pattern: **the result row is the proof that the work is done**, and it is written **together** with the totals, or not at all.

Table Storage can do that. A **transaction** (*entity group transaction*) takes up to 100 changes that share a **PartitionKey**, and does all or none:

```js
await table.submitTransaction([
  ['create', { partitionKey: 'p', rowKey: 'a', n: 1 }],
  ['update', { partitionKey: 'p', rowKey: 'b', n: 2 }, 'Merge', { etag }],
]);
```

- `create` fails with **409** when the row exists: somebody has already done this file.
- `update` with an `etag` fails with **412** when somebody else changed the row in between.

In both cases nothing of the transaction is written. Then read again and decide again. The partition is the border of the transaction; that is why everything here has the same one. (At a very large volume this one partition would become the bottleneck, and you would split the totals.)

### interview
The queue gives me at-least-once delivery, so the handler is idempotent: the result row, keyed by the content hash, is created in the same table transaction as the update of the totals. A duplicate fails on the create, and I treat that as done. Concurrent updates of the totals fail on the ETag, and I read again and retry. Any other error I let out, so that the host retries and finally moves the message to the poison queue.

### task
Register the function `process` for the queue `jobs` (connection `AzureWebJobsStorage`). For a message `{ id, name }`:

- read `<id>.txt` from `uploads` and count its words (separated by white space);
- in the table `results`, in the partition `files`, create the row `<id>` with `name` and `words`, and in the **same transaction** keep the row `totals` with `files` and `words` up to date. In the beginning there is no `totals` row.
- When the row `<id>` is already there, the work is done: change nothing, and end without an error.
- When another message changed the totals at the same moment, try again. Several run at once, so allow at least 10 tries.
- When the file is missing or Azure has a problem, let the error out.

### hints
1. One round of the loop: is the result row there? Then you are done. Otherwise read the totals (perhaps there are none), build the two changes, and submit them.
2. getEntity rejects with status 404 for a missing row. A small helper that gives back undefined in this case makes the rest readable.
3. After a 409 or 412 you don't have to find out who won. Go round again: the first thing the loop does is look for the result row.
4. Whether the totals row is created or updated depends on what you have read. For the update, pass the etag of the row you read, or the condition is not checked.

## step infrastructure
title: One file that deploys it
kind: code
lang: bicep
check: script
minutes: 12

### concept
The last step wires it together. The file in the editor works, but in the way of ten years ago: the function app gets a **connection string** with an account key.

An identity-based connection needs three things that fit together, and a Bicep file is the best place to see all three:

1. The app **has** an identity (`identity: { type: 'UserAssigned', … }`).
2. The identity **may** do it (role assignments).
3. The app **knows** which identity to use and where to go (settings with addresses and a client id, no secret).

The Functions host needs the storage account for itself, too: for its locks and for the messages of the trigger. For the setting `AzureWebJobsStorage`, you give it several settings with a **double underscore** instead of a connection string:

| Setting | Value |
|---|---|
| `AzureWebJobsStorage__accountName` | the name of the account |
| `AzureWebJobsStorage__credential` | `managedidentity` |
| `AzureWebJobsStorage__clientId` | the client id of the identity |

For the host, Microsoft asks for the role **Storage Blob Data Owner**; together with **Storage Queue Data Contributor** and **Storage Table Data Contributor** that covers the host and your code. The account belongs to this app alone, so here the account is the right scope.

### interview
Everything is in one Bicep file: the storage account with shared keys disabled, a user-assigned identity, its data roles on that account, and the function app with the identity attached. The app settings hold only endpoints and the client id, and the Functions host uses an identity-based connection for AzureWebJobsStorage. So there is no secret in the repository, the pipeline or the settings.

### task
Change the file so that no key is left:

- the storage account refuses shared keys (`allowSharedKeyAccess: false`);
- a user-assigned identity `id-files-<env>` (`Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31`), which is attached to the function app, also for the deployment container;
- the three role assignments for it on the storage account (their role ids are given), with correct names. A loop fits well here;
- the app settings: the three `AzureWebJobsStorage__…` settings from the table instead of the connection string, and for your code `AZURE_CLIENT_ID`, `FILES_BLOB_URL`, `FILES_QUEUE_URL` and `FILES_TABLE_URL`, with the addresses taken from the storage account.

### hints
1. The identity of an app is an object: a type, and a map whose keys are the resource ids of the identities, each with an empty object as its value. A key may be a string with a value put in.
2. The loop goes over the list of role ids. What changes from one round to the next must be part of the GUID, or all three assignments have the same name.
3. The storage account has a property primaryEndpoints with an address for blob, queue and table. When the last use of listKeys is gone, so is the last secret.
4. The deployment part of the function app has its own authentication: a type, and next to it the resource id of the identity.

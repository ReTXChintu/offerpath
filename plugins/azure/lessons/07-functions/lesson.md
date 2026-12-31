---
id: functions
title: "Azure Functions in Node"
order: 7
minutes: 25
interviewWeight: 3
topics: [azure functions, triggers and bindings, cold start, flex consumption, durable functions]
---

## concept
Your code imports the real `@azure/functions` library. The **host**, the program that calls your functions, is a small model: HTTP routes and keys, storage queue triggers with the poison queue, and output bindings to blobs, queues and tables. In a project of your own you would start the real one with `func start`.

## step http
title: An HTTP function
kind: code
lang: javascript
check: script
minutes: 7

### concept
In the **v4 programming model** a function is registered in code. There is no `function.json` any more:

```js
import { app } from '@azure/functions';

app.http('hello', {
  methods: ['GET'],
  route: 'hello/{name}',
  authLevel: 'anonymous',
  handler: async (request, context) => {
    context.log(`hello ${request.params.name}`);
    return { status: 200, jsonBody: { hello: request.params.name } };
  },
});
```

- The address is `/api/hello/asha`: the host puts `/api` in front.
- `request` is like the one of `fetch`: `await request.json()`, `request.query.get('x')`, `request.headers`. The parameters of the route are in `request.params`.
- You **return** the answer: `status`, `headers`, and `jsonBody` or `body`.
- `context.log` ties the line to this invocation, so you find it in Application Insights next to its request. `console.log` can't do that.
- `authLevel: 'function'` asks for a **key** in the header `x-functions-key`. A key is a shared secret, no login of a user: good for a webhook, not for your web app.
- One Function **App** holds many functions. They are deployed and scaled together (in Flex Consumption, scaled in groups).

If a handler throws, the host answers 500 with an empty body. So check the input and answer 400 yourself.

### interview
In the v4 model for Node I register functions in code with app.http and friends, and the handler gets a fetch-like request and a context and returns the response. The host does routing, function keys and scaling. I validate input and return a proper 400, because a thrown error is only a bare 500, and I log through the context, so the lines are correlated with the invocation. Function keys protect machine calls; users sign in with Entra ID.

### task
Register two functions. The store is given: `import { files } from './store.mjs'`, a `Map` from id to `{ id, name }`.

- `POST /api/files` (needs a function key): the JSON body has a `name`. Store the file with a new unique id. Answer **201** with the file as JSON and the header `Location: /api/files/<id>`. When the body is not JSON, or `name` is missing or empty, answer **400** with `{ error: '…' }`.
- `GET /api/files/{id}` (open to everybody): the file as JSON, or **404** with `{ error: '…' }`.

Log at least one line for each file you create, with the context.

### hints
1. Two registrations with two different function names. They may share a part of the route; the methods tell them apart.
2. Reading the body as JSON throws when it isn't JSON. That must become a 400, not a 500, so catch it. And remember that `null` is valid JSON.

## step queue-trigger
title: A queue trigger with bindings
kind: code
lang: javascript
check: script
minutes: 8

### concept
A **trigger** says when a function runs: an HTTP request, a message, a timer, a new blob. Each function has exactly one.

A **binding** connects it to data without SDK code. An **input binding** reads something before your code runs, an **output binding** writes something after it. You describe them, and the host does the work:

```js
import { app, input, output } from '@azure/functions';

const order = input.storageBlob({ path: 'orders/{orderId}.json', connection: 'Files' });

app.storageQueue('print', {
  queueName: 'to-print',
  connection: 'Files',            // the name of a setting, not the address itself
  extraInputs: [order],
  return: output.storageBlob({ path: 'labels/{orderId}.txt', connection: 'Files' }),
  handler: async (message, context) => {
    const content = context.extraInputs.get(order);
    return 'what you return is written to the output blob';
  },
});
```

- `{orderId}` in a path is filled in from the **JSON message** `{ "orderId": "o-7" }`.
- The message arrives already decoded and parsed. The host expects it in **Base64**; one sent as plain text never reaches your handler and ends in the poison queue. An input blob arrives as a `Buffer`, and as `null` when there is none. `content.toString('utf8')` makes a text of it.
- `connection: 'Files'` names a setting. With `Files__accountName` in the settings, the host signs in with the managed identity; there is no connection string.
- For a queue trigger the host does everything you wrote by hand in lesson 4: it receives, hides, deletes after success. When the handler **throws**, the message comes again, and after **5** tries it goes to `<queue>-poison`.

So never swallow an error in a triggered function. A handler that logs and returns has told the host that all is well, and the message is gone.

Bindings are fine for simple reads and writes. For conditions, streams or transactions, use the SDK inside the handler.

### interview
A function has one trigger and any number of input and output bindings, which are declarative, so simple reads and writes need no SDK code. For a queue trigger the host receives, retries and moves a message to the poison queue after five failures, but only if my handler lets the error out. Connections are names of settings, and with an identity-based connection there is no secret in them.

### task
Register a function `count-words` that runs for each message in the queue `uploads`. A message is JSON: `{ "id": "f-1" }`. The connection is called `Files`.

- The text to read is the blob `uploads/<id>.txt`; the result goes to the blob `results/<id>.json` as `{ "id": "f-1", "words": 3 }`. Use bindings for both.
- Words are separated by any white space. An empty file has 0 words.
- When the blob doesn't exist (yet), the message must be tried again.

### hints
1. Declare the input binding outside of the registration, because you need the same object twice: in extraInputs, and to get the value out of the context.
2. The input is a Buffer, so make a text of it first. Splitting an empty text gives a list with one empty text in it; filter those out.
3. "Try again" is what the host does when the handler throws. A missing blob arrives as null, which doesn't throw by itself.

## step plans
title: Cold starts and plans
kind: predict
minutes: 5
answer: 2

### concept
The **hosting plan** decides about price, scaling and the first request:

| Plan | Scales | After a quiet time | Good for |
|---|---|---|---|
| **Flex Consumption** | from 0 to 1,000 instances | a cold start, unless you keep **always ready** instances | the default for new apps; can reach a virtual network |
| **Premium** | from 1, by events | at least one warm instance | steady load, long jobs |
| **Dedicated** (App Service) | by your own rules | keep **Always On** on | you already pay for the plan |
| **Container Apps** | from 0, by events | a cold start, unless the minimum is 1 | your own container image |
| Consumption | from 0 to 200 | a cold start | the old one; on Linux it ends in September 2028 |

A **cold start** is the time to get a machine, start the host and Node, and load your code. Your part is the last one: fewer packages, bundling, no work at module level that can wait. Create SDK clients **once**, outside the handler, so that warm calls reuse their connections.

An HTTP function must answer within **230 seconds**, whatever the plan and your timeout say: the load balancer in front gives up. Longer work belongs behind a queue: answer 202 with an address where the result will be.

### interview
New apps go on Flex Consumption: it scales to zero, reaches a VNet, and I can pay for a few always-ready instances where cold starts hurt. Premium keeps instances warm all the time. I reduce my own part by bundling and by creating clients once outside the handler. HTTP calls have to answer within 230 seconds, so long work goes to a queue or Durable Functions and the client gets a 202.

### task
An HTTP API runs on **Flex Consumption**. It has traffic from 9 to 18 h and next to none at night. The monitoring shows: normal requests take 80 ms, but the **first request after a quiet time takes 4 seconds**, and the shop's partner complains. Nothing else is wrong, and money matters.

Which change fits best?

### choices
1. Raise `functionTimeout` in host.json
2. Move the app to a Dedicated plan with ten instances
3. Set one always ready instance for the HTTP functions, and bundle the code
4. Call the API from a timer function every second, so that it stays warm

### why
The 4 seconds are the cold start. **One always ready instance** answers the first request at once, and the plan still scales out from there. Bundling shortens the starts that remain, for example when a second instance is added under load.

A longer timeout changes nothing: no request was cut off. Ten instances solve it for many times the price. A timer that calls the API keeps *some* instance warm, costs executions day and night, and doesn't help when a second instance starts.

## step durable
title: The orchestrator that runs again and again
kind: predict
minutes: 5
answer: 2

### concept
**Durable Functions** is an extension for work with several steps: call this, then that, wait for a person for three days, try again on failure. It is the Azure counterpart of Step Functions, only that you write the flow in code:

- an **orchestrator** says what happens in which order;
- **activities** do the real work (write, send, charge).

While it waits, the orchestrator is **not in memory**, and you pay nothing. How does it know where it was? Every finished activity is written to a **history**. When there is something to do, the orchestrator starts **from the top** and *replays*: a `yield` whose result is in the history returns at once, without running the activity again, until the code comes to something new.

From this follows the one rule: an orchestrator must be **deterministic**. No `Date.now()`, no random numbers, no `fetch`, no database in it. It would get another answer at the next replay. Use `context.df.currentUtcDateTime`, and put everything else into activities. Activities run **at least once**, so they must be idempotent.

### interview
Durable Functions gives me workflows in code: an orchestrator calls activities, and its progress is kept as a history in storage. After each wait it is replayed from the start, with finished steps answered from the history. So the orchestrator has to be deterministic: no current time, no random values and no I/O; all of that belongs into activities, which run at least once and have to be idempotent.

### task
```js
df.app.orchestration('order', function* (context) {
  console.log('A');
  yield context.df.callActivity('reserveStock');
  console.log('B');
  yield context.df.callActivity('chargeCard');
  console.log('C');
});
```

One order runs through without any error. How often is each letter printed?

### choices
1. A once, B once, C once
2. A twice, B twice, C twice
3. A three times, B twice, C once
4. A once, B twice, C three times

### why
The orchestrator starts three times:

1. **Start**: prints A, asks for `reserveStock`, and leaves.
2. **Stock is reserved**: from the top, A again; the first `yield` returns from the history; B; asks for `chargeCard`, and leaves.
3. **Card is charged**: A, B, and now C.

The activities ran **once each**: a replay reads their results and doesn't call them. If the log bothers you, `context.log` with `context.df.isReplaying` tells you whether this is a replay.

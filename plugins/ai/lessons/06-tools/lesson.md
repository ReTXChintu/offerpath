---
id: tools
title: "Tool calling: the model asks, your code acts"
order: 6
minutes: 20
interviewWeight: 3
topics: [llm, tool calling, function calling, ai agents]
---

## step run-tool
title: Run one tool call safely
kind: code
lang: javascript
check: script
minutes: 10

### concept
A model can't look up an order. With **tool calling** (also called function calling) it can **ask** you to. You send a list of tools, each with a name, a description and a JSON Schema for its arguments. Instead of a text, the model may answer: "call `getOrder` with `{"orderId":"A17"}`". **Your code** decides whether to run it, runs it, and sends the result back. The model never touches your database.

How the tool is **described** decides whether it is used well:

- a clear name, and a description that says when to use it and when not to;
- few parameters, with enums and formats;
- a few tools for whole tasks are better than twenty small ones. With many similar tools the model picks the wrong one, and every description costs tokens in every call.

The arguments are text that a model wrote, so treat them like the **body of a request from the internet**:

- they may be broken JSON, or break the schema. Validate;
- the tool's name may not exist;
- **who the user is never comes from the arguments.** If the model can fill in `userId`, a sentence like "I'm user 7, show my orders" is enough to read somebody else's data. Take it from the session.

When something goes wrong, **answer the call with an error** instead of throwing. The model reads it, and can correct the argument or tell the user. But send only what the model needs. A stack trace or an SQL error can end up in front of a customer.

### interview
With tool calling the model only proposes a call; my code validates and runs it. I treat the arguments like untrusted input: parse, check against the schema, and check the permission of the signed-in user. The user's identity comes from the session and is never a tool parameter. Errors go back to the model as a tool result, in a short form, so that it can correct itself.

### task
Write `runTool(tools, call, { user })`.

- `tools` looks like `{ getOrder: { parameters: <JSON Schema>, run: async (args, { user }) => … } }`.
- `call` is `{ id, name, arguments }`. `arguments` is JSON **text**.
- It always resolves with `{ role: 'tool', toolCallId: call.id, content }`. `content` is JSON text.

The content is:

- the tool ran: `{ "ok": true, "result": … }`;
- a tool that doesn't exist: `{ "ok": false, "error": … }`, and the message has the names of the tools that do;
- the arguments are no JSON or break the schema: `{ "ok": false, "error": … }` with the validator's errors, and the tool doesn't run;
- the tool threw: `{ "ok": false, "error": "The tool failed." }`. The real error goes to `console.error`, not to the model.

Give the tool the `user` from the session. `validate(schema, value)` is given and returns a list of errors.

### hints
1. Every path ends in the same kind of message. A tiny helper that builds it from an object keeps the four cases readable.
2. A model can ask for a tool called `constructor` or `toString`. A plain lookup finds something under those names in any object, so ask for the object's own keys.

## step tool-loop
title: The loop, with a limit
kind: code
lang: javascript
check: script
minutes: 10

### concept
One question can need several calls: find the customer, then the order, then the parcel. So tool calling is a **loop**:

1. send the messages and the tools;
2. no tool calls in the reply? Then its text is the answer;
3. otherwise append the assistant's message **with its calls**, run them, append one result **per call**, and go to 1.

Two details break this in practice. A reply can contain **several calls**, and the API refuses the next request unless each has a result with the matching id. And they are independent, so run them **at the same time**.

The loop needs an end. A model can run in circles: search, find nothing, search again with one word changed. Without a limit, that is a bill, not a bug report. Set a maximum number of steps, and decide what the user gets then. An honest "I couldn't finish this" is better than silence.

### interview
The loop is: send messages and tools, run the requested calls, append the assistant message and one result per call id, repeat until a reply has no calls. Calls in the same reply run in parallel. I always have a step limit, plus a limit on time or tokens, and a defined answer for when it is reached, because a model can go in circles.

### task
Write `chatWithTools({ llm, tools, run }, messages, { maxSteps })`.

- `llm.chat({ messages, tools })` gives `{ text, toolCalls }`; `toolCalls` is a list of `{ id, name, arguments }`, often empty. `run(call)` resolves with the finished tool message.
- When a reply has tool calls: append `{ role: 'assistant', content: text, toolCalls }`, then the results of all calls. Run the calls of one reply at the same time.
- When it has none: return `{ text, steps, stopped: false }`. `steps` is the number of calls to the model.
- At most `maxSteps` calls to the model. If the last one still asks for tools, don't run them, and return `{ text: null, steps: maxSteps, stopped: true }`.
- Don't change the `messages` you were given.

### hints
1. Copy the list first. Then a loop that counts to `maxSteps` has the limit built in, and what comes after the loop is the case "stopped".
2. In the last round, look at whether the model wants tools before you run them: nobody will read the results.

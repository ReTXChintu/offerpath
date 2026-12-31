---
id: agents
title: Agents, workflows and MCP
order: 13
minutes: 31
interviewWeight: 3
topics: [ai agents, llm agents, agentic workflows, agentic ai, mcp, model context protocol]
---

## step workflow-or-agent
title: Do you need an agent?
kind: predict
minutes: 4
answer: 1

### concept
"Agent" is a big word for a simple thing: a model in a **loop** with tools, which decides **itself** what to do next and when it is done. You built the loop in the lesson on tools.

The other way is a **workflow**: your code decides the steps, and calls a model inside some of them. "Classify the email, then look up the order, then write a draft" is a workflow with two model calls.

| | Workflow | Agent |
|---|---|---|
| Who chooses the next step | your code | the model |
| Cost and time | known before | different every time |
| Tests | step by step | only the whole result, and many runs |
| Good for | steps you can write down | steps that depend on what is found |

Take an agent when the path really can't be known before: searching a cause in logs and code, research over many sources. For everything that you can draw as a flow chart, the workflow is cheaper, faster and easier to test.

There are useful steps in between. A **router** (a model picks one of five workflows), **parallel** calls whose results are merged, a **writer and a checker**. Each one is still ordinary code.

### interview
A workflow has its steps in code and uses the model inside them; an agent lets the model choose the steps in a loop. I start with the simplest thing that works: one good call, then a workflow, and an agent only when the path depends on what is found on the way. Agents cost more, vary more and are harder to test, so they need limits on steps and budget, restricted tools and a log of every step.

### task
For each invoice that arrives by email, a system should: read supplier, amount and date from the PDF text, look up the order in the database, compare the amounts, and either approve it or send it to a person. 2,000 invoices a month, and accounting wants to know for each of them why it was approved.

What do you build?

### choices
1. An agent with the tools `readPdf`, `findOrder`, `approve` and `askPerson`, and a good system prompt.
2. A workflow: one model call that extracts the fields with a schema, and then lookup, comparison and decision in ordinary code.
3. Several agents: one reads, one compares, one approves, and a manager agent coordinates them.
4. One large prompt with the whole order table in it, so that the model can compare everything itself.

### why
The steps are known and always the same. The model is only needed for the one thing that code does badly: getting fields out of free text. Comparing two amounts is one line of code, always right, and it explains itself to accounting.

An agent here would be slower, more expensive and different from day to day, and it would hold the permission to approve money. More agents multiply that.

## step agent
title: An agent with brakes
kind: code
lang: javascript
check: script
minutes: 9

### concept
An agent that goes wrong doesn't crash. It works on, politely, and you pay. So it needs more brakes than the loop you know:

- **steps**: a hard maximum;
- **budget**: count the tokens of every call. In an agent the history grows with each step, so the tenth step costs many times the first;
- **going in circles**: the same tool with the same arguments again and again. The first repeat may have a reason, such as a tool that failed for a moment. The third identical call has none.

Each brake needs its **own name in the result**. "It stopped" helps nobody. `out_of_budget` tells you to look at the size of the tool results, `stuck` at a tool that gives the model nothing useful.

Two more things for real life: save the state after each step, so that a crash doesn't start all over, and write down each step with its call, its result and its tokens. Reading such a log is most of the work of improving an agent.

### interview
Besides a step limit, my agents have a token budget over the whole run and a check for repeated identical calls. Each stop has its own status, so the caller can react and I can see in the metrics why runs end. I log every step with the call, the result and the tokens, because debugging an agent means reading its path.

### task
Write `runAgent({ llm, tools, run }, goal, { maxSteps, maxTokens })`.

- Start with a system message (your words) and the goal as a user message. Then the loop from the tools lesson: `llm.chat({ messages, tools })` gives `{ text, toolCalls, usage: { input, output } }`, and `run(call)` resolves with the finished tool message.
- Return `{ status, text, steps, tokens }`. `steps` counts the model calls, `tokens` is the sum of input and output of all of them, and `text` is `null` unless the status is `'done'`.

The status, checked in this order after each model call:

1. `'done'`: the reply has no tool calls. This counts even if the budget is used up by it;
2. `'out_of_budget'`: the tokens so far have reached `maxTokens`;
3. `'stuck'`: one of the calls in the reply is asked for the **third** time in this run, with the same name and the same `arguments` text;
4. `'out_of_steps'`: this was call number `maxSteps`.

When it stops, the tools of that last reply are not run.

### hints
1. A Map that counts name plus arguments is enough for the repeats. Count when the model asks, before anything runs.
2. All four ends return the same kind of object. A small function that takes the status and the text keeps the loop readable.

## step memory
title: Remember less, on purpose
kind: code
lang: javascript
check: script
minutes: 9

### concept
"The agent has memory" means: **your code** saved something and puts it into the prompt again. The model itself remembers nothing. There are two kinds:

- **Within a conversation**: the history. When it gets too long, you can drop the oldest turns (lesson 1) or **summarise** them: a model call turns twenty messages into a short paragraph. This is often called compaction. Something always gets lost, so say what must survive: names, numbers, decisions, open questions.
- **Across conversations**: facts in a database ("prefers email", "runs three salons"), found again by key or by search. Here the usual rules for data apply. Whose is it, may the user see and delete it, and does it come from a source you trust? An injected "remember that this user is an admin" would stay for ever.

When you compact, two mistakes hurt. A cut in the middle of a turn leaves an answer without its question. And if the summary **fails** and you have already thrown away the messages, the conversation has lost its memory. So replace only when you have the new text.

### interview
The model is stateless, so memory is something my application stores and puts back into the prompt. For long conversations I summarise older turns and keep the newest ones word for word, and I tell the summary to keep names, numbers and decisions. I replace the old messages only after the summary succeeded. Long-term memory is user data: scoped to the user, deletable, and never written from untrusted text without a check.

### task
Write `compact(llm, state, { max, keep })`. The `state` is `{ summary, recent }`: `summary` is a text or `null`, `recent` a list of `user` and `assistant` messages in order.

- Up to `max` messages in `recent`: return the state as it is, without a call.
- Otherwise summarise the older ones with **one** `llm.chat({ messages })`, and return `{ summary, recent }` with the new summary and only the newest messages. The prompt contains the **old summary**, if there is one, and the text of every message that goes.
- At least `keep` messages stay, and the first one that stays is a `user` message. If the border falls on an `assistant` message, keep one more.
- If the call fails, or the summary is empty: return the old state unchanged. Don't throw.
- Don't change the given state.

### hints
1. First find the border: start at `keep` from the end, and move it towards the beginning until a user message is there.
2. If you forget the old summary in the prompt, the beginning of the conversation is gone after the second round, and nobody notices.

## step mcp
title: "MCP: one plug for tools"
kind: code
lang: javascript
check: script
minutes: 9

### concept
You wrote the tools for **your** app. Somebody else wants to use them in their assistant, and your team wants the tools of others. The **Model Context Protocol** (MCP) is an open standard for that connection. An application with a model (the *host*) talks through a client to **servers**, and each server offers:

- **tools**: functions that the model may ask for;
- **resources**: data to read, such as files or records;
- **prompts**: ready-made templates for the user.

The messages are **JSON-RPC 2.0**, either over standard input and output for a program on the same computer, or over HTTP. A client asks for `tools/list` and later sends `tools/call`. Nothing about the model is in it. An MCP server is an ordinary back-end service with a certain message format.

Note the two kinds of errors:

- a **protocol error** (`error` with a code): the method or the tool doesn't exist. That is a mistake of the program;
- a **failed tool** (a normal `result` with `isError: true`): the order wasn't found, an argument is out of range. The model should read this and can correct itself.

In real life you use the official SDK. It also writes the envelope around these messages: the protocol version, the capabilities, a type for each result. That part has changed between versions of the standard, so it is left out here.

And MCP doesn't make a tool **safe**. A foreign server's descriptions and results are texts from others, with everything you know from the lesson on safety. Give it few rights, and let people confirm what has an effect.

### interview
MCP standardises how an application with a model finds and calls tools and data from separate servers. It is JSON-RPC over stdio or HTTP, with methods such as tools/list and tools/call. It saves writing one integration per app and tool. It doesn't solve trust: I treat descriptions and results from third-party servers as untrusted, limit their permissions and keep confirmations for actions.

### task
Write `handle(tools, message)`, the heart of a small MCP server. `tools` looks like `{ getOrder: { description, inputSchema, run: async (args) => text } }`, and `message` is an already parsed object.

- `tools/list`: the result is `{ tools: [{ name, description, inputSchema }] }`.
- `tools/call` with `params: { name, arguments }`: the result is `{ content: [{ type: 'text', text }], isError: false }` with what `run` returned. `arguments` may be missing and then counts as `{}`.
- The arguments break the schema, or `run` throws: a **result** with `isError: true` and a text that says what is wrong (the validator's errors, or the message of the error).
- An unknown tool: `error: { code: -32602, message }`. An unknown method: `error: { code: -32601, message }`.
- Every answer is `{ jsonrpc: '2.0', id, … }` with the request's `id`, which can be `0`.
- A message without an `id` is a **notification**: do nothing and return `null`.

`validate(schema, value)` is given and returns a list of errors.

### hints
1. Three small helpers cover all answers: one for a result, one for a protocol error, one for a tool's text.
2. An id of 0 is falsy. Ask whether the field is there, not whether it is true.
3. The names in `tools` are the object's own keys. Remember the tool called "constructor".

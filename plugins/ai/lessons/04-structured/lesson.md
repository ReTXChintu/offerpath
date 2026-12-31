---
id: structured-output
title: Structured output you can trust
order: 4
minutes: 17
interviewWeight: 3
topics: [llm, structured output, json schema, function calling, validation]
---

## step schema
title: A schema, and a check on your side
kind: code
lang: javascript
check: script
minutes: 8

### concept
As soon as code reads the answer, "please reply in JSON" is not enough. You need a **contract**: a JSON Schema that says which fields there are, their types and the allowed values.

The schema works twice:

1. **It goes to the model** with the request. Many APIs have a mode that forces the output to follow the schema, called structured outputs or strict mode. Others only take it as a strong hint.
2. **You validate the reply against it**, always. The answer may be cut off by the token limit, the model may refuse, the vendor may support only a part of JSON Schema, and next month somebody routes the call to another model.

Make the schema tight:

- `enum` for a fixed set of values. Otherwise you get "Billing", "billing issue" and "payments";
- a range for numbers;
- `required` for every field, and `null` as an allowed value for "not in the text". If there is no way to say "unknown", the model **makes something up**;
- `additionalProperties: false`, so that surprises show.

And remember what a schema can't do: it guarantees the **shape**, not the **truth**. `{"urgency": 5}` can be valid and wrong.

### interview
I define a JSON Schema with enums, ranges and an explicit null for "not in the text", send it with the request, and validate the reply on my side too, because answers can be cut off or refused and not every model enforces the schema. The schema only guarantees the shape. Whether the values are right is a question for an evaluation set.

### task
Support emails become tickets. Export two things:

**`ticketSchema`**, a JSON Schema for an object with exactly these fields, all required, and no others:

- `category`: one of `billing`, `technical`, `account`, `other`;
- `urgency`: a whole number from 1 to 5;
- `summary`: a text of 1 to 200 characters;
- `invoice`: a text, or `null` when the email names none.

**`parseTicket(text)`**, which takes the model's reply and returns `{ ok: true, value }`, or `{ ok: false, errors }` with a list of texts that is not empty. It never throws. Some models wrap JSON in a Markdown code fence: accept that too.

`validate(schema, value)` is given. It returns a list of errors such as `"urgency: must be at most 5, got 9"`, and an empty list when all is well. It knows `type` (one or a list), `enum`, `minimum`, `maximum`, `minLength`, `maxLength`, `properties`, `required` and `additionalProperties`.

### hints
1. "A whole number" has its own type name in JSON Schema, and a field that may be null has two types.
2. In `parseTicket` two things can go wrong: it is no JSON at all, or it is JSON that breaks the contract. Both end in a list of errors.

## step repair
title: One repair, then give up
kind: code
lang: javascript
check: script
minutes: 9

### concept
What do you do with a reply that doesn't fit the schema? Asking the same question again is a coin toss. A **repair** works better: show the model its own reply and the exact errors, and ask for a corrected version. Your validator's messages are written for that: "urgency: must be an integer, got "high"" is a clear instruction.

**One** repair, not a loop. If the second try fails too, the problem is somewhere else: the email doesn't contain the information, the schema is confusing, or the limit for the answer is too small. More tries cost money and time, and hide the bug. Fail in a clear way, and let the caller decide: a person looks at it, or the ticket gets the category `other`.

Count the repairs in production. A rate that goes up after a change of prompt or model is an early warning.

An answer that was **cut off** (`finish` is `length`) is special. It can't be valid, and a repair with the same limit is cut off again. Give the second call more room, or keep the texts in the schema short.

### interview
I validate, and on failure I make one repair call that contains the bad reply and the validator's errors. If that fails as well, I return a typed error and a person or a default takes over. I don't loop, because repeated failures mean that the prompt, the schema or the token limit is wrong. I also track the repair rate as a metric.

### task
Write `extractTicket(llm, email)`. `ticketSchema` and `parseTicket` from the last step are given.

- Call `llm.chat({ messages, schema, temperature: 0 })` with a system message (your own words) and the email as the user message. The reply has `text`.
- If `parseTicket` accepts it, return the ticket.
- If not, make **one** more call: the same messages, then the bad reply as an `assistant` message, then a `user` message with all the errors and the request to correct them. Send the schema again.
- If that is wrong too, throw an `Error` with the `code` `'INVALID_REPLY'` and the list in `errors`.
- An error of the call itself (a 503, say) goes through. It is no reason for a repair.

### hints
1. The second call continues the conversation of the first. The model has no memory, so everything has to be in the list again.
2. Two calls are not a loop. Written one after the other, the code reads like the rule itself.

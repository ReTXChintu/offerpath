---
id: prompts
title: Prompts as part of the code
order: 5
minutes: 16
interviewWeight: 2
topics: [llm, prompt engineering, few-shot prompting, prompt versioning, prompt caching]
---

## step few-shot
title: Rules, examples, input
kind: code
lang: javascript
check: script
minutes: 7

### concept
A prompt that works is mostly clear writing. A good order is:

1. **Who and what**: the task in one or two sentences.
2. **The rules**, with the hard cases: "A failed card payment is `billing`, also when an error code is named."
3. **Examples** (few-shot). Two to five good ones often do more than another paragraph of rules, above all for the format and for borderline cases. Use the difficult cases, cover every label, and keep them exactly in the form you want back.
4. **The input**, last.

Examples can be written as a short conversation: a `user` message with an input, then an `assistant` message with the ideal answer. The model then goes on in the same way.

There is also a reason of cost for this order. Many vendors have **prompt caching**: when a request begins with exactly the same tokens as an earlier one, that part is cheaper and faster. It works only from the **start** and only as long as nothing differs. So the fixed part goes first and the changing part last. A date, a user name or a random id in the first line spoils the cache for everything after it.

### interview
I put the stable part first, meaning the task, the rules and a few examples, and the user's input last. Examples show the format and the borderline cases better than long rules. The order also matters for prompt caching, which only works on an identical beginning, so I keep dates and names out of the system prompt and send them near the end.

### task
Write `classifyMessages({ rules, examples, user, today }, text)`, which returns the list of messages for a classifier.

- First the system message: exactly the text in `rules`.
- Then each of the `examples` (`{ input, label }`), in the given order: the input as a `user` message, then the label as an `assistant` message.
- Last, one `user` message with the text to classify. The model should also know today's date and the user's plan (`user.plan`): put them **here**, in words of your own.
- For two different users on two different days, everything before the last message must be identical.
- Don't change the lists you were given.

### hints
1. Ask for each piece: is it the same in every request? If not, it belongs in the last message.
2. One example becomes two messages. There is an array method that maps and flattens in one go.

## step versions
title: A prompt has versions
kind: code
lang: javascript
check: script
minutes: 9

### concept
Changing a prompt changes what your product does, like changing code. Still, many teams edit it in place, on a Friday, without a way back. Treat it like code:

- it lives in the repository, with a **version**, and goes through review;
- every answer is stored with the version that made it. Without that, "it got worse last week" can't be examined;
- a new version runs against the evaluation set first (lesson 11);
- then it goes to a **small share of users**, and to everybody only when the numbers are good.

For the share, a random number per request is wrong: the same user would jump between two behaviours. Take a **hash of the user's id** instead. It gives each user a fixed number from 0 to 99. With 10 percent, those below 10 get the new version. With 50 percent, those below 50, and the first ones are still among them. Put the prompt's name into the hash as well. Otherwise the same unlucky users are the test group for every experiment.

One more trap is filling in the values. If a customer's text contains `{{plan}}` or `$&`, it must arrive exactly like that, and not be expanded.

### interview
Prompts are versioned in the repository, and each answer is logged with its prompt version and model, so I can connect a change in quality to a change of prompt. I test a new version on a golden set and then roll it out by percentage, with a hash of the user id, so that a user always gets the same version. If the numbers drop, I set the percentage back to zero.

### task
Write `createPrompts(prompts, rollout)`:

```js
createPrompts(
  { summary: { v1: 'Summarise for a {{plan}} customer: {{text}}', v2: '…' } },
  { summary: { stable: 'v1', next: 'v2', percent: 10 } },
);
```

It returns an object with two functions:

- `versionFor(name, userId)`: `next` for `percent` percent of the users, else `stable`. The same user always gets the same answer, and whoever has `next` at 10 percent still has it at 50. A prompt that isn't in `rollout` throws.
- `render(name, version, values)`: the text with every `{{key}}` replaced by `values[key]`. An unknown name or version throws. A missing value throws an `Error` whose message has the key. Values are inserted exactly as they are.

### hints
1. For the share you need a number from 0 to 99 that depends only on the two texts. `node:crypto` has a hash; a few of its bytes are enough for a number, and the remainder does the rest.
2. Replace all placeholders in **one** pass, with a function that decides each replacement. Then nobody looks at the inserted texts again, and `$` has no special meaning.

---
id: tokens
title: Tokens, context windows and cost
order: 1
minutes: 17
interviewWeight: 3
topics: [llm, llm tokens, context window, temperature, llm cost]
---

## step this-lab
title: How this lab works
kind: read
minutes: 4

### concept
In this lab you build features **around** a language model: the call, the retry, the check on the answer, the search that finds the right text, the test that catches a worse prompt. It is ordinary back-end work with one unusual dependency: a service that is slow, sometimes wrong, and never quite the same twice. There is no machine-learning theory here.

Be clear about what is real:

- **Node, HTTP and streaming are real.** Your code is a normal ES module, and it talks HTTP to a server on your own computer.
- **The model is not.** It is a **scripted stand-in**: the checks decide what it answers, so that they can make it slow, wrong or gullible on purpose. No key, no cost, and nothing leaves your computer. You will learn nothing here about how good a certain model is.
- **The embeddings are a small hand-made table**, written for the lab's documents. Real ones are learned from huge amounts of text. The ways they fail here (codes and numbers) are ways real ones fail too.
- **The vector store is an array and a loop**, with the same kind of calls as a real one.
- **Time is virtual.** `setTimeout`, `Date.now()` and `AbortSignal.timeout` run on a clock the checks move, so a slow model costs you no time.

### Whose API is this?
The server's messages, tool calls, streaming and embeddings are shaped like OpenAI's **chat completions** API, because many vendors and local servers offer the same shape. Others differ. Anthropic's Messages API, for example, takes the system prompt as its own field and returns the answer as a list of blocks, and OpenAI itself has a newer API beside this one. Names, limits and prices change often, so read your vendor's documentation before you build.

You touch that shape in lessons 2 and 3 only. After that your functions get a small client called `llm`, with names that belong to no vendor. That is also a good habit at work: one file knows the vendor, the rest of the code doesn't.

### interview
If you have only practised this, say so: "I have built the parts around a model in a learning project, against a scripted stand-in: retries, streaming, tool calls, retrieval with access rules, evaluation. I have not run it with real users yet." Then go into detail. How you handle a wrong or slow answer tells an interviewer more than the name of a model.

## step what-costs
title: What the tenth message costs
kind: predict
minutes: 4
answer: 3

### concept
A model reads and writes **tokens**: pieces of words. In English a token is about four characters, or three quarters of a word. Other languages, code and long numbers need more. The exact number is in the `usage` of each reply, and vendors offer a way to count before you send.

Tokens matter three times:

- **Cost.** You pay per token, for the input and the output separately. An output token usually costs several times as much as an input token.
- **Time.** Output is written one token after another, so a long answer is a slow answer. Input is read much faster.
- **Room.** The **context window** is the most a model can take in one call: the instructions, the history, your documents **and** the answer together.

And one fact surprises people: **the model remembers nothing**. An API call has no session. A chat works because your code sends the whole conversation again, every time. (Some APIs can keep the history for you. The model still reads it all, and you still pay for it, often at a lower price for a part it has just seen.)

### interview
A model call is stateless: I send the instructions and the whole history each time, so the input tokens of a chat grow with every turn, and the sum over a conversation grows roughly with the square of its length. I count tokens, because they decide the cost, a good part of the latency and whether the request fits into the context window. I limit the length of answers, since output tokens are the slow and expensive ones.

### task
A support chat has a system prompt of **500 tokens**. Every question is **100 tokens** and every answer **200 tokens**. The code sends the whole conversation each time.

How many **input** tokens does the call for the **10th** question have?

### choices
1. 100
2. 600
3. 1,500
4. 3,300

### why
The system prompt (500), nine earlier questions with their answers (9 × 300 = 2,700) and the new question (100): **3,300**. The first call had 600.

All ten calls together have 19,500 input tokens, for 1,000 tokens that the user typed. That is why long chats need a limit, which you write next.

## step fit-history
title: Fit the conversation into the window
kind: code
lang: javascript
check: script
minutes: 6

### concept
When a chat gets too long, the API refuses it with an error, usually in the middle of your best customer's longest conversation. So cut it yourself, before the call:

1. **The instructions always stay.** Without the system message, the assistant forgets its rules.
2. **The new question always stays.**
3. **Leave room for the answer.** The window holds input and output together.
4. Fill what is left with the **newest** turns, and drop whole turns: a question together with its answer. An answer without its question confuses the model, and with tool calls (lesson 6) the API refuses such a history.

Dropping is the simplest way. Another one is to replace the old part by a summary, which you build in the lesson on agents.

### interview
I set a token budget per part of the prompt: instructions, history, documents and the answer. For the history I keep the system message and the newest whole turns, and drop or summarise older ones. I never cut in the middle of a turn, because an answer without its question, or a tool result without its call, makes the request invalid or misleading.

### task
Write `fitHistory(messages, { window, reply, count })`. It returns the messages to send, in their old order.

- `messages[0]` is the system message and the last one is the new question. Both always stay.
- A **turn** is a user message with everything after it, up to the next user message.
- Keep as many of the **newest** turns as fit. As soon as one doesn't fit, it and everything older goes.
- The kept messages may use at most `window − reply` tokens. `count(text)` gives the tokens of one message's `content`.
- If the system message and the new question alone are too much, throw an `Error` with the `code` `'TOO_LONG'`.
- Don't change the list you were given.

### hints
1. First group the messages between the system message and the new question into turns. A new group starts at each user message.
2. Start with the tokens of the two that always stay. Then go through the groups from the newest to the oldest, and stop at the first that would go over the limit.

## step temperature
title: The same email, two labels
kind: predict
minutes: 3
answer: 2

### concept
A model doesn't pick "the answer". For every next token it has a list of candidates with probabilities, and one is drawn. **Temperature** says how boldly:

- **near 0**: nearly always the most likely token. For extracting, classifying, tool calls and answers from documents;
- **higher** (towards 1): less likely tokens get a chance. For ideas and varied texts.

Low temperature makes answers **more alike, not identical, and not more true**. The same request can still give another answer, because of how the servers calculate and because vendors update models. Some newer models don't let you set it at all. So build your code as if every call could answer differently: check the shape, and test with many examples instead of one.

### interview
Temperature controls how much randomness there is in choosing the next token. I set it low for extraction, classification and answers from documents, and higher for creative text. It isn't a switch for correctness: a wrong answer at temperature 0 is just wrong more consistently, and even there I can't rely on identical output. So I validate the output and measure quality on a test set.

### task
Your code sorts support emails into `billing`, `technical` and `other` with a temperature of **1**. The same email sometimes gets `billing` and sometimes `other`. What is the best next step?

### choices
1. Ask three times and take the first answer that comes back.
2. Set the temperature to 0. After that the label is always the same, and correct.
3. Set the temperature low, say exactly in the prompt when each label applies, and measure on a set of labelled emails.
4. Write "always give the same answer" into the prompt.

### why
A low temperature removes most of the wobble, but an email that jumps between two labels usually shows that the **rule is unclear**: is a failed card payment billing or technical? Say it in the prompt, with an example, and then check on labelled emails whether it got better.

Temperature 0 alone makes it more stable, not right, and doesn't promise the same answer for ever. A sentence in the prompt has no influence on how tokens are drawn.

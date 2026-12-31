---
id: rag
title: "RAG: answers from your documents"
order: 10
minutes: 31
interviewWeight: 3
topics: [rag, retrieval-augmented generation, citations, hallucination, access control, multi-tenant]
---

## step cite
title: An answer with sources
kind: code
lang: javascript
check: script
minutes: 9

### concept
A model knows nothing about your product, your prices or last week's change. **Retrieval-augmented generation** (RAG) is the usual answer to that: **search** the right chunks, put them **into the prompt**, and let the model answer **from them**.

Why not train the knowledge into the model? Fine-tuning teaches a style or a format well, and facts badly. It can't forget a price that changed, can't say where a sentence is from, and can't hide a document from one of the users. With RAG you change a document, and the next answer is right.

**Citations** are what makes the answer checkable. Number the chunks, ask for the numbers in the text, and turn them into links. They help twice: the user can check, and **your code** can check, too. A number that you never sent is a clear sign that the model made something up.

A citation proves that the chunk was in the prompt. It doesn't prove that the chunk really says that. For this you need the evaluation in the next lesson.

### interview
RAG means that I retrieve relevant chunks for a question and put them into the prompt, so the model answers from my documents instead of its memory. Compared with fine-tuning, updates are immediate, I can show sources, and I can enforce access rights per user. I number the chunks, ask for citations, map them back to documents in code, and reject an answer that cites something I never sent.

### task
Write `answerFrom(llm, question, chunks)`. A chunk is `{ id, title, text }`.

- Make one call to `llm.chat({ messages, temperature: 0 })`. The prompt has the question and every chunk with its number, starting at 1: `[1] …`. Tell the model to answer only from these texts and to cite like `[1]`.
- Return `{ text, sources }`. `sources` are the cited chunks as `{ id, title }`, each once, in the order in which the answer first cites them. The model may write `[1][3]` or `[1, 3]`.
- If the answer cites a number that you didn't send, don't show it: return `{ text: null, sources: [] }`.

### hints
1. First find every pair of square brackets that has only numbers, commas and spaces in it, then the numbers inside. `[see above]` is not a citation.
2. Check the numbers against the list before you build the sources. One invented number spoils the whole answer.

## step unknown
title: The right to say "I don't know"
kind: code
lang: javascript
check: script
minutes: 8

### concept
The worst answer of a support bot isn't "I don't know". It is a wrong refund period in a friendly tone. If the texts don't have the answer, a model often fills the gap with something that sounds likely. That is called a **hallucination**.

You need two gates, because they catch different things:

1. **Before the model**: search found nothing that is good enough. Then don't call it at all. That is free, fast and can't go wrong.
2. **In the model's instructions**: the chunks look related but don't answer the question. "Do you refund gift cards?" finds the page about refunds, and it says nothing about gift cards. Give the model a **fixed word** to reply with in that case, such as `NO_ANSWER`. Your code can recognise it. A free sentence like "Unfortunately I couldn't find…" comes in a hundred forms.

And a third one, in code: an answer **without any citation** isn't from your documents. Treat it as unknown.

Then help the user with the next step, for example a person. And save these questions: the list of what people ask and your documents don't answer is worth a lot.

### interview
I make refusing a normal result. If retrieval finds nothing above a calibrated threshold, I don't call the model. If it finds related text, the model has a fixed token for "the context doesn't answer this", which my code turns into a polite refusal with a way to a person. An answer without citations counts as unsupported. I log the refused questions, because they show gaps in the documents, and I test refusals just like answers.

### task
Write `support({ llm, search }, question)`. `search(question)` resolves with chunks `{ id, title, text, score }`, best first.

It returns `{ status: 'answered', text, sources }`, or `{ status: 'unknown', text: REFUSAL, sources: [] }`:

- use only chunks with a `score` of at least `MIN_SCORE`. None left: unknown, **without** calling the model;
- the prompt tells the model to reply with exactly `NO_ANSWER` when the texts don't have the answer. This reply means unknown, also with spaces or a full stop around it;
- a reply without a valid citation means unknown, and so does one with an invented number.

`ask(llm, question, chunks, rule)` is given. It is the function from the last step with one more sentence for the system prompt, and it returns `{ text, sources }` (`text` is `null` after an invented number).

### hints
1. Every way to "unknown" returns the same object. Collect the conditions, and there are only two returns in the end.
2. An answer without a citation has an empty list of sources. You don't need to search the text again.

## step access
title: Not everyone may read everything
kind: code
lang: javascript
check: script
minutes: 9

### concept
A RAG system over company documents is a **new door to all of them**. Someone asks "What discount does Globex get?", and the assistant answers politely from a contract that this person must never see.

The rule: **a document that the user may not read never reaches the prompt.** Not "the prompt says not to mention it". What is in the prompt can come out.

So the filter belongs in the **search query**, and it is made from the **session**:

- from the signed-in user's tenant and role, as your server knows them. Never from the question, a parameter in the request, or something the model said;
- in **every** search: vector, keyword, and any cache of answers (lesson 14);
- **closed when in doubt.** A user without a tenant is a bug somewhere else. If your filter then says "tenant is undefined", some stores ignore the condition and return **everything**. Refuse instead.

Filtering after the search is second best: it can leave you with too few chunks, and the forbidden texts have already been in your process and perhaps in your log.

### interview
Permissions are applied at retrieval time: each chunk has its tenant and audience as metadata, and the filter is built from the server-side session, never from user input or the model. So a forbidden document never enters the prompt, where no instruction could protect it reliably. The filter is on both searches, it fails closed when the tenant is missing, and I have tests that ask one tenant's questions as another tenant.

### task
Write `searchFor({ llm, store }, user, question, k)`. It is a hybrid search that respects the user's rights. `fuse(lists, k)` is given.

- `user` comes from the session: `{ tenantId, role }`, with the role `'customer'` or `'staff'`.
- A row has a `tenantId`: a customer's, or `'public'` for everyone. A user sees the rows of the own tenant and the public ones.
- A row has an `audience`: `'customer'` or `'staff'`. Customers see only `'customer'`; staff see both.
- Both searches filter with `where`, for example `{ tenantId: ['a', 'b'], audience: ['c'] }`: a list means "one of these". Ask each for 20 candidates, and return the best `k`.
- No user, no `tenantId`, or a role you don't know: throw an `Error` with the `code` `'NO_ACCESS'` before anything is searched or embedded.

### hints
1. Build the filter in one small function that either returns a complete one or throws. Then nothing can get past it.
2. A role that isn't in your list of roles gets nothing. Don't write "if it is a customer… else everything".

## step where-is-it-wrong
title: Which half is broken?
kind: predict
minutes: 5
answer: 2

### concept
A wrong answer from a RAG system has one of two causes, and the repairs have nothing in common:

- **Retrieval**: the right chunk wasn't in the prompt. Look at chunking, hybrid search, filters, the threshold, the number k.
- **Generation**: the right chunk was there, and the model ignored or misread it. Look at the prompt, the order and number of chunks, the model.

So the first question is always: **what was in the prompt?** Save for each answer the ids of the chunks with their scores, the prompt version and the model. Without that, you are guessing, and most people guess "the prompt", because it is the easiest thing to change.

There is a third possibility: the document itself is wrong or out of date. Then the system works, and the page needs an author.

### interview
I debug RAG in two halves. First I look at which chunks were retrieved. If the right one is missing, it is a retrieval problem, and I check whether it exists in the index, at which rank it comes, and whether a filter or the threshold removed it. Only if it was in the prompt do I work on the prompt or the model. That is why I log chunk ids and scores with every answer.

### task
A customer asks: "How long are my bookings kept after I cancel?" The help centre says **90 days**. The assistant answers "You can export your bookings under Settings [1]". The log shows the chunks that were sent:

```text
[1] Export bookings                       0.41
[2] Cancel your plan (first part)         0.38
[3] Refunds > Yearly plans                0.31
```

The part "Cancel your plan > What happens to your data", which has the 90 days, was at place 6, and k is 3. What do you look at first?

### choices
1. The prompt: tell the model to read the texts more carefully.
2. The temperature: it is probably too high.
3. The retrieval: why the right part is only at place 6, for example with a hybrid search, more candidates and a re-ranker.
4. The model: a larger one would have known the answer.

### why
The model did its best with what it got: the 90 days weren't in the prompt. Neither a better instruction nor a lower temperature can change that, and a larger model can't know your help centre. It could only guess more convincingly.

The part exists and is at place 6, so the index is fine. A keyword search ("kept", "cancel", "bookings") pushes it up, and 20 candidates with a re-ranker give it a chance to win.

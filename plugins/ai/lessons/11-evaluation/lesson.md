---
id: evaluation
title: Evaluation before you change the prompt
order: 11
minutes: 26
interviewWeight: 3
topics: [llm evaluation, evals, golden set, retrieval recall, llm as a judge, regression testing]
---

## step recall
title: Measure the search alone
kind: code
lang: javascript
check: script
minutes: 9

### concept
"I tried five questions, and it looks better now." That is how a prompt gets better for five questions and worse for fifty others. An **evaluation** (or "eval") is the test suite of an AI feature: a fixed set of cases, a score, and a comparison with the last version.

Start with a **golden set**: 30 to 50 real questions, with what a good answer needs. Take them from support tickets, not from your imagination. Mix easy ones, codes and typos, questions with **no** answer, and questions that this user **must not** get answered. Each bug from production becomes a new case.

Then measure the two halves separately, the search first. It needs no model, costs next to nothing, and is exact:

- **recall@k**: which share of the documents that belong to the question is among the first k? What the search doesn't find, the model can't use.
- **MRR** (mean reciprocal rank): how far up is the first right one? 1 for the first place, 1/2 for the second, 1/3 for the third, 0 if it is missing. Then the mean of all questions.

Look at the **misses** more than at the number. Ten missed questions usually have two or three causes.

### interview
I keep a golden set of real questions with the documents that answer them, and measure retrieval on its own first: recall at k tells me whether the right chunk was found at all, and MRR how high it was ranked. It is deterministic and cheap, so it can run in CI on every change. Then I read the misses, because they fall into a few groups like codes, synonyms or bad chunking.

### task
Write `evaluateSearch(cases, search, k)`.

- A case is `{ question, relevant }`, with a list of document ids. Cases with an empty `relevant` have no answer: leave them out of the numbers.
- `search(question)` resolves with chunks that have a `docId`, best first. Several chunks can be from the same document, and there may be more than k of them. The first `k` **chunks** count.
- Return `{ recall, mrr, misses }`:
  - `recall`: per case, the share of `relevant` that is among the first k chunks; then the mean;
  - `mrr`: per case, 1 divided by the place of the first chunk from a relevant document, or 0; then the mean;
  - `misses`: a list of `{ question, wanted, got }` for each case with a recall below 1. `wanted` are the relevant ids that are missing, `got` the document ids that were found, each once, in order.

### hints
1. Work out one case completely first: its share, its place, what is missing. The rest is a mean over a list of such results.
2. Two chunks of the same document count once for the recall. Go through `relevant` and ask for each whether it was found, not the other way round.

## step grade
title: Judge an answer
kind: code
lang: javascript
check: script
minutes: 9

### concept
How do you check a text that is worded differently each time? In layers, from cheap and exact to expensive and fuzzy:

1. **Rules in code.** Does the answer contain "90 days"? Does it cite the right document? Did it refuse when it should? These are exact, free, and catch most regressions.
2. **A model as the judge**, for what rules can't see: "Does the answer contradict the reference?" Give it the question, a reference answer and the answer to judge. Ask one clear yes-or-no question instead of a mark from 1 to 10, and let it write a short reason.
3. **People**, for a sample, and to **check the judge**. Compare the judge's verdicts with your own on 50 answers. If they often differ, fix the judge's instructions before you believe its numbers.

Judges have known weaknesses. They like long answers and texts that sound like their own, and can be talked into something by the text they judge. And the judge is a model call, so it fails like one. "The judge gave no verdict" must never count as "passed".

### interview
I grade in layers: deterministic checks first, such as required facts, citations and refusals, and a model as a judge only for what code can't decide, with a reference answer and a yes-or-no criterion. I calibrate the judge against human labels. If the judge fails or returns garbage, the case is marked for a human and not as passed.

### task
Write `gradeAnswer(llm, test, answer)`.

- `answer` is `{ status, text, sources }` from the last lesson: `status` is `'answered'` or `'unknown'`, a source has a `docId`.
- `test` is `{ question, refuse, mustInclude, mustCite, reference }`. With `refuse: true` the system should say that it doesn't know.
- Return `{ pass, reason }`, with a text of your own as the reason, plus `needsHuman: true` when the judge gave no usable verdict.

In this order; the first problem ends it with `pass: false`:

1. `refuse` and `status` must fit together. For a right refusal the result is `pass: true`, and you are done;
2. each text in `mustInclude` is in the answer. Upper and lower case don't matter;
3. each id in `mustCite` is among the sources;
4. the judge: one `llm.chat({ messages, schema: verdictSchema, temperature: 0 })` with the question, the reference and the answer in the prompt. Its reply is `{"pass": true, "reason": "…"}`. Return that verdict. If the call fails or the reply isn't of that shape: `{ pass: false, reason, needsHuman: true }`. Never throw.

`verdictSchema` and `validate(schema, value)` are given.

### hints
1. The order saves money: the model is only asked about answers that passed everything code can check.
2. Parse and validate inside the same try as the call. `"pass": "yes"` is not a verdict, although it is truthy.

## step gate
title: Better on average, broken where it counts
kind: code
lang: javascript
check: script
minutes: 8

### concept
Now the change of prompt becomes a normal pull request: run the golden set with the old and the new version, compare, and let CI decide.

An average alone is dangerous. "From 88% to 90%" can mean that three questions were fixed and two were broken, one of them "never show another customer's contract". So look at three things:

- the **pass rate**, against a mark you set;
- the cases that are **broken now**, by name. A person looks at them;
- **critical** cases (access, safety, money, legal) which must pass whatever the average says.

Model output varies, so one case that flips may be chance. Run cases several times when you compare versions, use a low temperature, and don't argue about one percent on 40 cases. That is less than half a question.

The same run belongs before a **change of model**, too. Vendors retire model versions, so sooner or later you have to move. With a golden set that is an afternoon. Without one it is a leap in the dark.

### interview
A prompt or model change goes through the same gate as code: the golden set runs in CI, and I compare it with the baseline case by case. It needs a minimum pass rate, no broken critical case, and no missing results. I look at the list of fixed and broken cases rather than only the average, because an average can hide a serious regression.

### task
Write `compareRuns(baseline, candidate, { passMark })`. Both are lists of `{ id, pass, critical }` (`critical` may be missing). The lists can be in a different order.

Return `{ ship, passRate, fixed, broken, reasons }`:

- `passRate`: the share of the **candidate's** cases that pass (0 for an empty list);
- `fixed`: the ids that failed before and pass now. `broken`: the ids that passed before and fail now. Both sorted;
- `reasons`: a list of texts, one for each reason not to ship. `ship` is `true` when it is empty.

Reasons not to ship:

- the pass rate is below `passMark`;
- a critical case fails in the candidate, whether it passed before or not. Name its id;
- a case of the baseline is missing in the candidate. Name its id: a run that crashed half-way must not look good.

A broken case that isn't critical is listed in `broken`, but it alone doesn't stop the change.

### hints
1. Make a Map from id to case for each run. The four questions are then short lookups.
2. New cases that the baseline doesn't have count for the pass rate, but they are neither fixed nor broken.

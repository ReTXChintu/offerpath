# LLM and RAG integration interview questions

Short model answers. Say them in your own words, and link them to something you have built: here, or at work. If you have only practised with this lab's scripted model, say so, because the next question will be about real users. The scenario questions have no single right answer: the interviewer wants to hear how you find the cause, how you limit the damage, and what you change so that it doesn't happen again.

## Calling a model

### 1. What are tokens, and why does a developer have to care?
They are the pieces of words that a model reads and writes, about four characters each in English. They decide three things: the cost, because input and output are paid per token; the time, because the output is written one token after another; and whether a request fits into the context window, which holds input and output together. I count them, limit the length of the answers and record the real usage of every call.

### 2. How does a chatbot remember what I said before?
The model doesn't. Each call is stateless, so the application sends the history again with every message. That makes long chats slow and expensive, so I keep the system message and the newest whole turns, and drop or summarise older ones. Facts that have to survive the conversation are stored in a database and put into the prompt when they are needed.

### 3. What does temperature do?
It controls how much chance there is in picking the next token. I set it low for extraction, classification and answers from documents, and higher for creative texts. It doesn't make answers correct, and even at 0 I can't rely on identical output. So I validate each answer and measure quality over many examples.

### 4. How do you make model calls reliable?
A timeout for every call, and a few retries for 429, 5xx, timeouts and broken connections, with exponential backoff and jitter. If there is a Retry-After, I wait that long. A 400 or 401 isn't repeated. I check whether the SDK already retries, so that the tries don't multiply. For important features there is a second model as a fallback, and a decent message when nothing works.

### 5. Why stream the answer, and what makes it harder?
People see the first words after a moment instead of waiting for the whole text. It is harder because network chunks don't match events, so I buffer and parse complete lines. The status code is already sent when an error comes in the middle, so errors need their own event. I can only check the full answer at the end. And I abort the model call when the user leaves, or I pay for text that nobody reads.

### 6. Scenario: the monthly bill for the model tripled, and the number of users is the same. How do you find out why?
I look at the tokens per call, by feature, customer, model and prompt version, and at the day when it changed. The usual suspects are: a longer prompt or more chunks after a release, chats whose history grows without a limit, retries on top of the SDK's retries, an agent that goes in circles, a fallback that silently sends everything to the large model, or one customer with a script. First I limit the damage with a budget per customer. Then I fix the cause, and add an alert on cost per hour.

### 7. Scenario: at the busiest time of the day, a third of your calls fail with 429. What do you do?
More retries make it worse. First I respect Retry-After and slow down on our side, with a queue and a limit on parallel calls, and I give the live chat priority over background jobs. Then I reduce the need: a smaller prompt, a cache for frequent questions, a small model for simple tasks, batch processing at night. If it is real demand, I ask the vendor for a higher limit. Users see "this takes a moment" and not an error.

## Output, prompts and tools

### 8. Scenario: a model reads fields from invoices, and one import in twenty breaks because its JSON is wrong. What do you do?
I look at the broken replies first. Are they cut off by the token limit, wrapped in prose, or do they have invented categories? Then I give the model a JSON Schema with enums, ranges and null for "not in the text", and use the vendor's structured output mode if there is one. I still validate on my side, make one repair call with the validator's errors, and after that send the invoice to a person instead of breaking the import. I track the repair rate. And I tell the team that a schema guarantees the shape, not the truth, so the amounts need a check against the order.

### 9. What makes a good prompt, and how do you manage changes to it?
A clear task, rules with the hard cases, a few examples, and the user's input last. The fixed part comes first, so that prompt caching works. Prompts are versioned like code, and the version is logged with every answer. A change runs against a golden set and is then rolled out to a small share of the users first.

### 10. Explain tool calling.
I send the model a list of tools with descriptions and JSON Schemas. Instead of a text it can answer with a request to call one of them. My code checks the arguments, runs the tool, and sends the result back, in a loop with a step limit, until the model answers with text. The model only proposes. The arguments are untrusted input, and the user's identity always comes from the session.

### 11. Scenario: your assistant refunded an order that the customer never asked to refund. What went wrong, and what do you change?
A tool with an effect ran because a model wanted it. Perhaps the model misread the request, or an instruction was hidden in an email or a document. I switch the refund tool off and look at the log of that conversation: which text came before the call? The fix isn't a better prompt. Actions with an effect become a pending action that the customer confirms with a button, with a summary made from the real arguments. The tool also gets the user's own rights and a limit on the amount.

## Retrieval

### 12. What is an embedding?
A vector that a model makes from a text, so that texts with a similar meaning point in a similar direction. I compare them with cosine similarity. Vectors from different models can't be compared, so a new embedding model means embedding everything again. I do that into a second index and switch over when it is complete.

### 13. How do you choose the chunk size?
I start with the structure of the document, headings and paragraphs, at a few hundred tokens, with a small overlap when a section must be split. Each chunk carries the title and the heading in its text, and metadata for the source and access. Too small chunks lose their context, too big ones have a vague vector and cost tokens. Then I measure recall on a test set and adjust.

### 14. Exact search, IVF, HNSW: when do you use which?
Exact search compares every row. It is always right, and fast enough for tens of thousands of vectors. Approximate indexes look at a part and can miss something. IVF searches the nearest lists; it builds fast and needs data first. HNSW walks a graph; it has better recall at the same speed and needs more memory. I measure recall against exact search, and I check how filters work together with the index.

### 15. pgvector or a dedicated vector database?
If the product already uses PostgreSQL, I start with pgvector: the chunks live beside the permissions, in one transaction, one backup and one query. A dedicated store pays off with very many vectors or searches, or for features I need and don't have. The price is a second system to keep in sync, including the access rights.

### 16. Why hybrid search and re-ranking?
Vector search understands paraphrases and fails on codes and names. Keyword search does the opposite. I run both and merge the ranks with reciprocal rank fusion, because the scores aren't comparable. A re-ranker then reads the question with each of about twenty candidates and picks the best five. It is an optional step with a timeout, so a failure only means a slightly worse order.

### 17. RAG or fine-tuning?
RAG for knowledge: documents change, answers need sources, and users have different rights. Fine-tuning for behaviour: a fixed format, a tone, a narrow task with many examples. A fine-tuned model can't cite, can't forget an old price and can't hide a document from one user. I try a good prompt first, then RAG, and fine-tuning only when measurements show that I need it.

### 18. Scenario: your help bot promises refunds for gift cards, and no page says anything about gift cards. How do you stop it from making things up?
I can't prevent it completely, so I build several gates. No good chunk: no call and an honest refusal. A fixed word for "the documents don't say", which my code turns into a refusal. Citations that my code checks against what I sent, and no answer without one. Then I add this question to the golden set, with other questions that have no answer, so that I see when the refusal stops working. And I tell the authors of the help pages that customers ask about gift cards.

### 19. Scenario: a customer sees the answer from another customer's contract. What do you do now, and later?
It is a security incident. I switch the feature off or limit it to public documents, find out from the logs who saw what, and inform the people responsible for data protection, because there may be a legal deadline. Then I look for the hole: a search without the tenant filter, often the second one that was added later, a filter after the search, or a cache without the tenant in its key. The filter belongs in every query, is built from the session, and fails closed. I add tests that ask for one tenant's data as another tenant, as critical cases that block a release.

### 20. Scenario: users say that the answers got worse last week. Nobody changed the prompt. Where do you look?
I compare answers from before and after, and look at the retrieved chunks first. Did an import fail, or did documents change? Is the share of refusals or the average score different? Then the model: did the vendor update it, or does a fallback answer more often? Did another release change chunking, k or a threshold? The golden set tells me whether retrieval or generation dropped. For the future, I pin the model version where possible, log model and prompt version with each answer, and run the golden set every night.

## Quality, safety and agents

### 21. How do you test a feature whose output is different each time?
In layers. The code around the model gets normal unit tests with a fake model: retries, parsing, permissions. Retrieval is measured with recall on a golden set. Answers are checked with rules, such as required facts, sources and refusals, and with a judge model for the wording, which I calibrate against people. In CI, a release needs a pass mark and no failing critical case.

### 22. What is prompt injection, and can you prevent it?
Text that the model reads acts as an instruction, typed by the user or hidden in a document, an email or a tool result. I separate instructions from data and mark the data, but that only lowers the risk. So I design for the case that it works: few permissions, confirmation for actions, no secrets in the prompt, and output that is treated as untrusted, without images and with links only to known hosts.

### 23. Scenario: your company wants an assistant that reads all incoming emails and can answer them itself. What do you say?
That is the dangerous combination: private data, text from strangers and a way to send something out. Any sender could write instructions for the assistant. I'd start with drafts that a person sends, which already saves most of the time. The assistant sees only what it needs for this email and has no tool to forward or search everything. I measure how often drafts are sent unchanged. Only for narrow cases with fixed templates, such as "we received your invoice", would I talk about sending automatically.

### 24. Workflow or agent?
A workflow has its steps in code, with model calls inside them. An agent chooses its steps itself, in a loop with tools. If I can draw the flow chart, I build the workflow, because it is cheaper, predictable and can be tested step by step. An agent makes sense when the path depends on what it finds, for example in a search for the cause of an error. Then it needs limits on steps and budget, a check for repeated calls, and a log of every step.

### 25. What is MCP?
The Model Context Protocol, an open standard for connecting applications that use a model with tools and data. A server offers tools, resources and prompts; the messages are JSON-RPC over standard input and output or HTTP. The gain is that a tool is written once and works in many applications. It doesn't make a tool trustworthy, so foreign servers get few rights, and their texts count as untrusted input.

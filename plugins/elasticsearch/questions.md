# Elasticsearch interview questions

Short model answers. Say them in your own words, and link them to something you have built: in this lab, or at work. If you know a part only from here, say so: "I have practised it, but not run a cluster in production". The scenario questions have no single right answer. The interviewer wants to hear how you look for the cause, how you limit the damage, and what you change afterwards.

## Foundations

### 1. What is an inverted index?
A list from each term to the documents that contain it, often with the number of times and the positions. Text is cut into terms when it is stored, and the query goes through the same steps. A search looks up a few terms and combines their lists, so it doesn't read the documents. Lucene keeps these lists in segments that never change; an update writes a new document and marks the old one as deleted.

### 2. When do you add Elasticsearch to a system that has PostgreSQL?
When search becomes a feature of its own: good ranking, typo tolerance, synonyms, autocomplete, facets over a lot of data. For simple cases PostgreSQL full-text search or a trigram index is enough, and it is always consistent with the data. Elasticsearch is a second system that is fed and run separately and is a little behind. I treat it as a copy that can be rebuilt, never as the source of truth.

### 3. text or keyword?
Text is analysed into words, for full-text search. Keyword keeps the exact value, for filters, sorting and aggregations. When I need both, I use a multi-field, for example `name` and `name.raw`. Ids, postcodes and status values are keywords, also when they look like numbers.

### 4. What does dynamic mapping do, and why do you switch it off?
It takes the type of a new field from the first value it sees, and that type can't change later. So one odd first document can make all later ones fail, or a typo makes a new field. User data as object keys can lead to thousands of fields. In production I write the mapping myself and set `dynamic` to `strict`.

### 5. What is an analyser made of?
Character filters change the raw text, one tokenizer cuts it into tokens, and token filters change, drop or add tokens: lower case, accents, stop words, stems, synonyms. It runs when a document is indexed and again on the search text, and both must end in the same terms. I test it with the analyze API.

### 6. Scenario: a search for "C++ developer" on a job board returns C# jobs as well. What do you do?
First I'd look at the tokens with the analyze API. The standard tokenizer drops the signs, so C++, C# and C all become "c". I'd add a mapping character filter that turns C++ and C# into words of their own before the tokenizer runs. An analyser for indexing can't be changed for existing documents, so I make a new index with it, reindex, and move the alias. Before that I'd test it with the most frequent real searches, because such a change can break others.

### 7. How do you build autocomplete?
For small data, a `match_bool_prefix` query on a normal text field. For more speed, a field with edge n-grams, so that a beginning is a normal term, with a different search analyser, because the search text must not be cut up. If I suggest searches and not documents, I aggregate over the whole title. In the browser I debounce and cancel old requests.

## Queries and relevance

### 8. Why does my term query find nothing?
Most likely the field is `text`. Its terms are lower case and cut into words, and `term` looks for exactly the value I sent. For text I use `match`, and for exact values a keyword field. Another reason is a field name that doesn't exist, which is no error either. I check the mapping first.

### 9. What is the difference between must and filter?
Both have to match. `must` counts for the score, `filter` doesn't, and its results can be cached. The user's words go into must; brand, price, status and dates go into filter. That keeps the ranking about the words and makes the search cheaper.

### 10. How does BM25 score a document?
For each term: how rare it is in all documents, how often it is in this field, with less and less effect, and how long the field is compared with the average. The scores of the terms are added. So rare words and short fields count more, and repeating a word hardly helps. Scores can only be compared within one query.

### 11. Scenario: the product team says "the search results are bad". How do you start?
I'd ask for examples: what was typed, what came, what was expected. I collect 50 to 100 real searches from the logs, above all frequent ones and those without results, and have people judge the results. Then I have a number, such as precision at ten or nDCG. With the explain API I find out why single results are where they are. Typical repairs are a boost for the title, synonyms, typo tolerance, or a wrong analyser. I change one thing at a time, measure again on the whole list, and then test with real users.

### 12. How do you bring popularity into the ranking?
With a function_score query: a logarithm of the sales or clicks, and perhaps a decay function for the age. The logarithm keeps a bestseller from winning every search. I watch out for zero, because multiplying with the logarithm of a new product's sales removes it. Relevance of the text stays the main part.

### 13. How do you handle typos?
A match query with `fuzziness: AUTO`: no typo in very short words, one from three letters, two from six. With a prefix length of one it is cheaper and finds fewer silly things. So that correct input still comes first, I add the same words without fuzziness or as a phrase in a should clause.

### 14. What is wrong with an array of objects?
It is flattened: the connection between the fields of one object is lost, so "red" and "L" can match in two different variants. The `nested` type keeps each object as a hidden document, and a nested query checks its conditions within one object. The price is more documents, and each change rewrites all of them.

### 15. Are aggregations exact?
Most are. A terms aggregation over several shards can be slightly wrong, because each shard only sends its own top values. The answer contains the possible error, and a larger `shard_size` reduces it. `cardinality` is an estimate by design. For facets that is fine; for accounting I'd use the database.

## Writing and operations

### 16. Scenario: an integration test saves a product and then searches for it. It fails "sometimes". Why?
Elasticsearch is near real time: a search sees a document only after the next refresh, by default within a second. When the refresh happens to come between the two lines, the test passes. A get by id would always see it. In the test I refresh the index once after the setup, or write with `refresh: 'wait_for'`. I'd also ask whether the application has the same problem: a user who saves something and then doesn't see it in the list. I don't solve that with `refresh: true` on every write, because it creates many small segments.

### 17. Scenario: a nightly import of a million products reports success, but thousands are missing. Where do you look?
At the bulk responses. A bulk request answers 200 even when single items fail, and the details are in `errors` and `items`. I'd expect mapping errors, which are permanent, or 429, which means the server was busy. The import has to check each item, retry only 429 with a growing pause, and collect the others with their reason. Afterwards I'd add a check that compares the number of documents with the database, and an alert.

### 18. Two processes update the same document. How do you avoid a lost update?
With optimistic concurrency control. I send the sequence number and primary term that I read along with my write. If somebody was faster, I get a 409, read again and repeat my change. If I only set single fields, a partial update with `retry_on_conflict` is enough.

### 19. How do you keep the index in step with the database?
Not with two writes from the request handler, because one can fail. I write an outbox row in the same transaction, or read the database's change stream, and a worker updates the index in bulk. Events can come twice or late, so the document id is the database id, and an external version keeps older events out. A regular comparison finds what was missed anyway.

### 20. Scenario: the price on the product page is right, but the search result shows last week's. What happened, and what do you do?
The index missed an update, or an older event overwrote a newer one. I'd compare the document's version with the database row, and look whether it is one product or many: then check the outbox for a backlog, the worker's log for refused items, and its lag. Right away, I can index the affected products again from the database. Afterwards I'd add external versions if they are missing, an alert on the age of the oldest event, and a nightly comparison. For money, the page should always take the price from the database.

### 21. Scenario: the shop is open day and night, and the analyser of an index with 50 million products must change. How do you do it?
The application knows only an alias. I create a new index with the new analyser, with replicas and refresh switched off for the copy, and run the reindex API as a task in the background, slowed down if the shop feels it. Then I switch both settings back on, compare counts and a list of important searches, and move the alias in one atomic request. Changes that arrived during the copy need a second pass with external versions, or double writes, and I think about deletes separately. The old index stays for some days as a way back. If the application doesn't use an alias yet, that is the first thing I'd change.

### 22. How many shards does an index need?
I go by size: 10 to 50 GB for a shard. A few gigabytes need one primary. More shards make each search ask more places, and every shard costs memory. The number of primaries is fixed at creation; replicas can change at any time, and they give safety and more search throughput.

### 23. Scenario: a cluster gets slower every month, although the traffic stays the same. What do you check?
First the number of shards and indices: often there is an index for each day and customer, thousands of tiny shards that fill the heap. Then heap usage and garbage collection, the slow log for expensive queries such as leading wildcards, deep pages or huge aggregations, and the disk: above the watermarks, Elasticsearch stops placing shards and later makes indices read-only. The repair is usually fewer, larger shards with rollover, a lifecycle policy that deletes old data, and filters instead of scored clauses.

### 24. Scenario: one node has its CPU at 100 %, the others are idle. What is going on?
A hot shard. Either the routing sends one big customer to a single shard, or all writes go to one index whose shards sit on one node. I'd look at which shards are there and which requests they get. More nodes don't help, because a shard isn't divided. A big customer gets an index of its own behind an alias, or its data is spread over several routing values.

### 25. Vector search or BM25?
Both. BM25 finds exact words, names and numbers; vectors find similar meaning with other words. Their scores can't be compared, so I merge the two lists by rank, with reciprocal rank fusion. Vectors need an embedding model, more memory, and a new calculation for all documents when the model changes, so I first measure whether they improve the searches that fail today.

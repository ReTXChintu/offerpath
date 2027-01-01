---
id: project
title: "Project: a job search"
order: 14
minutes: 50
interviewWeight: 3
topics: [elasticsearch, search ui, facets, autocomplete, zero-downtime reindexing]
---

## concept
You build the search of a job board: the index, the result page with facets, the suggestions under the search box, and the move to a new design while people are using it. There are 240 postings like this one:

```js
{
  id: 'job-001', title: 'Senior backend engineer', company: 'Café Digital',
  city: 'Berlin', country: 'Germany', remote: true,
  salary_min: 60000, salary_max: 80000, skills: ['Node.js', 'Kafka'],
  posted: '2026-03-04T09:00:00Z', updated: '2026-03-04T09:00:00Z',
  applicants: 12, description: 'You own services that talk over events …',
}
```

Each step works on its own: from the second one on, you get a finished index.

## step index
title: The index
kind: code
lang: javascript
check: script
minutes: 15

### concept
Start from what people do on the page, not from the data:

| On the page | What the index needs |
|---|---|
| search for words | text with an analyser of your own |
| suggestions while typing | the beginnings of words |
| "12 jobs: Senior backend engineer" | the whole title as one value |
| filters and boxes | keywords, numbers, booleans, dates |

One field of the data can need three ways of being indexed. That is what multi-fields are for. Each of them costs disk space and time for writing, so only add what the page uses.

### interview
I design the index from the queries. For each field I ask whether it is searched by words, filtered, sorted, or completed while typing, and give it the types it needs with multi-fields. Synonyms only go into the search analyser. I keep the definition in the repository, like a database migration, and every change gets a new versioned index behind an alias.

### task
Export `jobsIndex = { settings, mappings }`. The checks create an index from it and fill it with jobs.

- `title`, `company` and `description` are searched by words with `match`: singular and plural are the same, upper case and accents don't matter, and `C++`, `C#` and `C` are three different things.
- For these searches, `js` means `javascript` and `k8s` means `kubernetes`. The synonyms are **not** stored in the index.
- `title.suggest` finds the beginnings of words, from 2 to 15 letters. "react" must not find what only begins with "re".
- `title.raw` and `company.raw` are the whole values.
- `id`, `city`, `country` and `skills` are exact values. `remote`, the salaries, `applicants`, `posted` and `updated` get fitting types.
- Unknown fields are refused.

### hints
1. Write four analysers: one for storing text and one for searching it, one for storing beginnings and one for searching those. Then the mapping is only a list of names.
2. The order inside an analyser: signs first, then words, lower case, accents, synonyms, stems. If the stems came before the synonyms, the words in your list wouldn't be recognised.
3. Check your analysers one at a time. The red line tells you which search failed; ask yourself on which side, storing or searching, the two words part ways.

## step search
title: The result page
kind: code
lang: javascript
check: script
minutes: 15

### concept
One request brings the whole page: hits, total, facets, and the sentence with the marked words.

**Which filter goes where?** The boxes for skills and for countries behave differently:

- Skills are added up: "Node.js" **and** "Kafka". Each choice makes the result smaller, so the numbers in the box should shrink as well. That is a normal filter.
- A job has one country, and people want to compare. The country box keeps its other countries, so the country must not limit its own box.

**Highlighting** gives you pieces of the text with the found words marked. Careful: a job description comes from a stranger. If you put that HTML into the page as it is, you have an XSS hole. With `encoder: 'html'`, Elasticsearch escapes the text and leaves only your own marks as real tags.

**Equal scores** are normal here, because many jobs have the same title. Without a second sort key their order is undefined, and a job can appear on two pages.

### interview
A search page is one request: a bool query with the words in must and the choices in filter, aggregations for the facets, and highlighting. A facet where the user can switch between values is filtered by all choices but its own, with a post_filter and filter aggregations. I add a second sort key, so paging is stable, and let the highlighter escape HTML, because descriptions are user content.

### task
Write `searchJobs(client, { text, country, skills, remote, minSalary, page })` for the index `jobs`, which has the fields from the first step. Every option may be missing. With **one** request, return:

```js
{
  total: 31,
  jobs: [{ id: 'job-007', title: 'Node.js developer', highlight: 'You build … <mark>APIs</mark> …' }],
  facets: {
    countries: [{ value: 'Germany', count: 9 }, …],
    skills: [{ value: 'Node.js', count: 31 }, …],
  },
}
```

- `text`: **all** words in the title, or all in the description. Typos are forgiven. The title counts more.
- `country`: exactly this one. `skills`: an array; the job has **all** of them. `remote: true`: only remote jobs. `minSalary`: `salary_max` is at least this much.
- 10 jobs on a page, `page` starts at 1. Best first; with equal scores, the newest `posted` first.
- `highlight`: the first piece of the description with the words in `<mark>`, as safe HTML. `null` when nothing in the description fits.
- `facets.countries` follows all choices **except** the country. `facets.skills` follows all choices.

### hints
1. Put every choice except one into the normal filter. Then ask for each part of the answer whether it should know the last one.
2. Without a text there are no scores to compare, and the newest job should still come first. One list of sort keys can serve both cases.
3. The highlighter has settings for your own tags and for escaping. Its answer is missing completely for hits without a match in that field.

## step suggest
title: Suggestions while typing
kind: code
lang: javascript
check: script
minutes: 8

### concept
If you show the first hits as suggestions, the list says "React developer" five times, because 20 companies look for one. People want different **searches**, not different jobs. So don't ask for documents, ask for **values**: a `terms` aggregation on the whole title, over the documents that fit what was typed.

Suggestions are asked for with every key. So keep them cheap: no hits, no exact total, few buckets. In the browser: wait about 150 ms after the last key, and drop answers that arrive too late.

### interview
Suggestions are values, not documents, so I aggregate over the keyword version of the title with a prefix query on an edge n-gram field, with size 0. In the front end I debounce and cancel older requests, so a slow answer can't overwrite a newer one.

### task
Write `suggestTitles(client, typed)` for the index `jobs`. It returns at most **5** different titles, those with the most jobs first:

```js
[{ title: 'React developer', jobs: 24 }, …]
```

Every word typed must be the beginning of a word in the title. For a text without at least two letters or digits, return an empty list **without** asking Elasticsearch.

### hints
1. The index has a field made for this. Which one holds the beginnings, and which one the whole title?
2. The answer needs no documents at all, only groups with their sizes.
3. Decide about the empty and the too short text before you build the request.

## step live-move
title: Move while people write
kind: code
lang: javascript
check: script
minutes: 12

### concept
In lesson 11, nobody changed anything during the copy. In reality the copy takes an hour, and the application goes on writing: through the alias, into the **old** index. After the switch, those changes are missing.

The plan:

1. Copy everything.
2. Move the alias. From now on, new writes go to the new index.
3. **Copy again** what was changed since the start of step 1.

Step 3 has a trap. A job may have been changed a second time after the switch. Then the new index has the newest version, and the second copy would bring back an older one. **External versions** prevent that: the application writes with the version number of its database row, and the copy takes it along with `version_type: 'external'` in `dest`. What is newer wins; the rest are conflicts that you let pass with `conflicts: 'proceed'`.

Deletes don't show up in such a copy. That is why this application never deletes a job; it closes it. Other ways are to write to both indices during the move, or to replay the outbox from lesson 10.

### interview
While the reindex runs, the application keeps writing to the old index. So after moving the alias I run a second reindex for everything changed since the start, with external versions, so a newer document in the new index is never overwritten by an older one. Deletes need extra care: soft deletes, double writes, or replaying events.

### task
Write `moveJobs(client, { target, definition })`. The alias `jobs` points to one index. Move it to a new index `target`, made from `definition` (`{ settings, mappings }`).

- The application writes through the alias at any time, also during your copy. It sets `updated` to the current time and uses external versions.
- In the end, the new index has **every** job in its newest version. No change is lost, and none is undone.
- A search through the alias works at every moment. Right after the switch, changes of the last moments may be missing for a short while.
- Return the name of the old index.

### hints
1. Decide before the first copy what "since the start" means, and remember it. Afterwards it is too late to ask.
2. A copy reads like a search. What about a change that arrived a few milliseconds before it?
3. Both copies can meet documents that are already there in a newer version. That is no failure, and it must not stop the copy.

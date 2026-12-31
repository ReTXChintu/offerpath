---
id: monitoring
title: "Application Insights and a little KQL"
order: 11
minutes: 17
interviewWeight: 2
topics: [application insights, kql, azure monitor, distributed tracing, sampling]
---

## concept
In these steps you write a **query**, not JavaScript. A small KQL runner for this lab executes it on rows that look like those of Application Insights. It knows `where`, `project`, `extend`, `summarize`, `order by`, `top`, `take`, `count`, `distinct`, `join` and `let`, with the common functions. Your result shows under the checks.

## step failures
title: What is failing right now?
kind: code
lang: kql
check: script
minutes: 8

### concept
**Azure Monitor** collects metrics (numbers over time, cheap, good for alerts) and logs (rows, good for questions). **Application Insights** is its part for applications. A Node app sends its data with OpenTelemetry: call `useAzureMonitor()` from `@azure/monitor-opentelemetry` before anything else is loaded.

Then you have tables: `requests` (what came in), `dependencies` (what you called: databases, HTTP, queues), `exceptions` and `traces` (log lines). You ask them in **KQL**, where rows flow from top to bottom through pipes:

```
requests
| where timestamp > ago(1h) and success == false
| summarize failed = count(), slowest = max(duration) by name
| order by failed desc
```

- `summarize … by …` is GROUP BY. `countif(condition)` counts the rows for which it is true.
- Averages hide pain. Use `percentile(duration, 95)`: 95 of 100 requests are faster than this.
- `==` compares; a single `=` gives a column its name.
- Filter by time **first**. It is the index, and you pay for a part of these queries by the data they read.

**Sampling.** A busy app sends only a part of its rows, to save money. Each row then carries an `itemCount`: "I stand for this many". `count()` counts the rows that are stored; **`sum(itemCount)`** gives the number of requests that happened. `sumif(itemCount, condition)` does it with a condition.

### interview
I instrument Node with the Azure Monitor OpenTelemetry package and query requests, dependencies, exceptions and traces in KQL. For an incident I start with the failure rate and the 95th percentile per operation in the last hour, and compare them with yesterday. Because of sampling I sum itemCount instead of counting rows. Alerts go on what users feel, such as the failure rate and latency, not on CPU.

### task
The table `requests` has the columns `timestamp`, `name`, `success` (true or false), `resultCode`, `duration` (in ms), `itemCount` and `operation_Id`.

For the **last hour**, show each operation that has **at least one failed request**, with the columns:

- `name`
- `total`: how many requests there were, sampling included
- `failed`: how many of them failed, sampling included
- `p95`: the 95th percentile of `duration` of the stored rows

The operation with the most failures comes first.

### hints
1. Filter the time before you summarize. The filter for "at least one failed" can only come after it, because the number doesn't exist before.
2. All three numbers come out of one summarize, grouped by the name. Don't throw the good requests away at the beginning, or total is wrong.
3. Each stored row stands for itemCount requests, so add those numbers up. There is a sum with a condition for the failed ones.

## step exceptions
title: From a failed request to its exception
kind: code
lang: kql
check: script
minutes: 9

### concept
One click may pass through the web app, a function and a database call. **Distributed tracing** gives all of it one id: the first service makes it, and it travels along in the HTTP header `traceparent` (a W3C standard) and in the properties of a message. In the tables it is the column **`operation_Id`**. Every row with the same id belongs to the same click.

So you can go from "this request failed" to "because of this exception" with a **join**:

```
requests
| join kind=inner (exceptions | project operation_Id, type) on operation_Id
```

Two traps:

- Without `kind`, KQL takes **`innerunique`**: it first keeps only *one* row for each key on the left side. If the web app and the function have a request each in the same operation, one of them disappears from your result. Write `kind=inner`.
- A join gives a row for **each pair**. A request whose code tried three times and threw three times appears three times. Count different operations with **`dcount(operation_Id)`**, not rows.

And an exception in the table doesn't mean that the request failed: the code may have caught it.

When both sides have a column with the same name, the right one gets a `1` at the end (`timestamp1`). Keep only what you need from the right side with `project`.

### interview
All telemetry of one user action shares the operation id, which travels in the W3C traceparent header, so I can join failed requests with the exceptions and dependency calls behind them. In KQL I write join kind=inner explicitly, because the default removes duplicates from the left side, and I count distinct operations, because one request can log several exceptions.

### task
Besides `requests` you have `exceptions` with the columns `timestamp`, `type`, `outerMessage` and `operation_Id`.

For the **last 24 hours** and only for **failed** requests, show which types of exceptions are behind them:

- `name`: the name of the request
- `type`: the type of the exception
- `operations`: in how many different operations this happened

Most operations first.

### hints
1. Filter the requests first: time and failure. Then join the exceptions on the id they share.
2. Say the kind of the join yourself; the default loses rows when two requests belong to the same operation.
3. After the join, group by two columns. Which of the aggregates counts different values and not rows?
